# Library Management System — Deployment Guide (GCP)

## Architecture
- **VM-1 (frontend-gateway-vm)**: Frontend (Nginx) + API Gateway (Node.js) — tag: `gateway-vm`
- **VM-2 (catalog-vm)**: Catalog Service (Node.js/Express) + MySQL — tag: `backend-vm`
- **VM-3 (membership-vm)**: Membership Service (Python/Flask) + PostgreSQL — tag: `backend-vm`

Languages: **Node.js** (Catalog Service, Gateway) + **Python** (Membership Service) — satisfies 2 distinct languages.
Databases: **MySQL** + **PostgreSQL** — satisfies 2 distinct database technologies.

---

## STEP 0 — Push to Git

```bash
cd library-management-system
git init
git add .
git commit -m "Initial commit: catalog-service, membership-service, api-gateway, frontend"
git remote add origin https://github.com/<your-username>/library-management-system.git
git branch -M main
git push -u origin main
```

---

## STEP 1 — Create 3 GCP VMs (with network tags set at creation)

Via Console: for each VM, in the "Networking" section during creation, add the Network Tag shown below.

| VM Name | Network Tag |
|---|---|
| frontend-gateway-vm | gateway-vm |
| catalog-vm | backend-vm |
| membership-vm | backend-vm |

(All: e2-medium, Debian 12 (bookworm))

Note their internal/external IPs from **Compute Engine → VM instances**.

---

## STEP 2 — Firewall rules (gateway-only access to backends — IMPORTANT)

Create 2 rules, NOT 3 — this correctly restricts backend access to only the gateway, not the whole internet:

**Rule 1 — public can reach the gateway/frontend only:**
- Name: `allow-public-to-gateway`
- Targets: Specified target tags → `gateway-vm`
- Source filter: IPv4 ranges → `0.0.0.0/0`
- Protocols/ports: TCP → `80, 8080`

**Rule 2 — only the gateway can reach the backend services:**
- Name: `allow-gateway-to-backends`
- Targets: Specified target tags → `backend-vm`
- Source filter: **Source tags** → `gateway-vm` (NOT an IP range — this is the key difference)
- Protocols/ports: TCP → `4000, 5000`

This means `catalog-vm:4000` and `membership-vm:5000` are unreachable from your laptop directly — only from the gateway VM. That's correct and required by constraint #3 in the paper ("API Gateway must act as the sole entry point").

---

## STEP 3 — Install Docker on all 3 VMs

SSH into each VM (`gcloud compute ssh <vm-name> --zone=<zone>` or Console SSH button) and run:
```bash
sudo apt-get update
sudo apt-get install -y docker.io git
sudo systemctl enable docker
sudo systemctl start docker
sudo usermod -aG docker $USER
exit
```
Log back in so the docker group applies.

---

## STEP 4 — Deploy Catalog Service + MySQL on catalog-vm

```bash
git clone https://github.com/<your-username>/library-management-system.git
cd library-management-system/catalog-service

docker run -d --name mysql-db --restart unless-stopped \
  -e MYSQL_ROOT_PASSWORD=changeme123 \
  -e MYSQL_DATABASE=catalogdb \
  -e MYSQL_USER=catalogadmin \
  -e MYSQL_PASSWORD=changeme123 \
  -p 3306:3306 \
  mysql:8.0

sleep 20

docker build -t catalog-service .

docker run -d --name catalog-service --restart unless-stopped --network host \
  -e PORT=4000 \
  -e DB_HOST=127.0.0.1 \
  -e DB_PORT=3306 \
  -e DB_NAME=catalogdb \
  -e DB_USER=catalogadmin \
  -e DB_PASS=changeme123 \
  catalog-service

curl http://localhost:4000/health
```

---

## STEP 5 — Deploy Membership Service + PostgreSQL on membership-vm

```bash
git clone https://github.com/<your-username>/library-management-system.git
cd library-management-system/membership-service

docker run -d --name postgres-db --restart unless-stopped \
  -e POSTGRES_DB=membershipdb \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=changeme123 \
  -p 5432:5432 \
  postgres:16

sleep 15

docker build -t membership-service .

docker run -d --name membership-service --restart unless-stopped --network host \
  -e PORT=5000 \
  -e DB_HOST=127.0.0.1 \
  -e DB_PORT=5432 \
  -e DB_NAME=membershipdb \
  -e DB_USER=postgres \
  -e DB_PASS=changeme123 \
  membership-service

curl http://localhost:5000/health
```

---

## STEP 6 — Deploy API Gateway + Frontend on frontend-gateway-vm

```bash
git clone https://github.com/<your-username>/library-management-system.git
cd library-management-system/api-gateway

docker build -t api-gateway .

docker run -d --name api-gateway --restart unless-stopped -p 8080:8080 \
  -e PORT=8080 \
  -e CATALOG_SERVICE_URL=http://<CATALOG_VM_INTERNAL_IP>:4000 \
  -e MEMBERSHIP_SERVICE_URL=http://<MEMBERSHIP_VM_INTERNAL_IP>:5000 \
  api-gateway

curl http://localhost:8080/health
curl http://localhost:8080/api/books

cd ../frontend
docker build -t frontend .

docker run -d --name frontend --restart unless-stopped -p 80:80 \
  -e GATEWAY_URL=http://<GATEWAY_VM_EXTERNAL_IP>:8080 \
  frontend
```

---

## STEP 7 — Test end to end

Open `http://<GATEWAY_VM_EXTERNAL_IP>` in your browser:
1. Add a book (proves Catalog Service + MySQL working through gateway)
2. Register a member (proves Membership Service + PostgreSQL working through gateway)
3. Borrow a book (proves cross-service interaction — gateway routes to BOTH backends for one action)

**Take screenshots of:**
1. `docker ps` on all 3 VMs
2. `docker images` and `docker volume ls` on all 3 VMs (Docker hygiene)
3. Direct DB queries proving persistence:
   - `docker exec -it mysql-db mysql -u catalogadmin -pchangeme123 -e "SELECT * FROM books;" catalogdb`
   - `docker exec -it postgres-db psql -U postgres -d membershipdb -c "SELECT * FROM members;"`
   - `docker exec -it postgres-db psql -U postgres -d membershipdb -c "SELECT * FROM borrow_records;"`
4. Failed curl from your laptop to `catalog-vm:4000` and `membership-vm:5000` directly (proves gateway-only access)
5. Successful curl/browser through the gateway's public IP
6. GCP Console: 3 VMs running, firewall rules
7. GitHub commit history

---

## Assumptions to state in your document
- Firewall restricts backend access to gateway VM tag only (not public), per "sole entry point" constraint.
- Single container per service per VM, no orchestration tool used, per assignment scope.
- Passwords set via environment variables for exam/demo purposes.
- Borrow action calls both Membership Service (create record) and Catalog Service (decrement availability) via the gateway, demonstrating cross-microservice coordination through the single entry point.
