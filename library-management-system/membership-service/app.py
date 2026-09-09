import os
import time
from flask import Flask, request, jsonify
from flask_cors import CORS
import psycopg2
from psycopg2 import OperationalError

app = Flask(__name__)
CORS(app)

# --- Config comes ONLY from environment variables, never hardcoded ---
PORT = int(os.environ.get('PORT', 5000))
DB_HOST = os.environ.get('DB_HOST', 'localhost')
DB_PORT = os.environ.get('DB_PORT', '5432')
DB_NAME = os.environ.get('DB_NAME', 'membershipdb')
DB_USER = os.environ.get('DB_USER', 'postgres')
DB_PASS = os.environ.get('DB_PASS', 'postgres')


def get_connection():
    return psycopg2.connect(host=DB_HOST, port=DB_PORT, dbname=DB_NAME, user=DB_USER, password=DB_PASS)


def init_db():
    for attempt in range(10):
        try:
            conn = get_connection()
            cur = conn.cursor()
            cur.execute('''
                CREATE TABLE IF NOT EXISTS members (
                    id SERIAL PRIMARY KEY,
                    name TEXT NOT NULL,
                    email TEXT,
                    joined_at TIMESTAMP DEFAULT NOW()
                )
            ''')
            cur.execute('''
                CREATE TABLE IF NOT EXISTS borrow_records (
                    id SERIAL PRIMARY KEY,
                    member_id INTEGER REFERENCES members(id),
                    book_id INTEGER NOT NULL,
                    book_title TEXT NOT NULL,
                    borrowed_at TIMESTAMP DEFAULT NOW(),
                    returned_at TIMESTAMP
                )
            ''')
            conn.commit()
            cur.close()
            conn.close()
            print("Membership Service: connected to PostgreSQL at", DB_HOST)
            return
        except OperationalError as e:
            print(f"DB not ready yet (attempt {attempt+1}/10): {e}")
            time.sleep(3)
    print("Could not connect to database after retries.")


@app.route('/health')
def health():
    return jsonify({"status": "ok", "service": "membership-service"})


# --- Members ---
@app.route('/members', methods=['GET'])
def get_members():
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT id, name, email, joined_at FROM members ORDER BY joined_at DESC")
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return jsonify([{"id": r[0], "name": r[1], "email": r[2], "joined_at": r[3].isoformat()} for r in rows])


@app.route('/members', methods=['POST'])
def add_member():
    data = request.get_json(force=True)
    name = data.get('name')
    email = data.get('email')
    if not name:
        return jsonify({"error": "name is required"}), 400
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("INSERT INTO members (name, email) VALUES (%s, %s) RETURNING id", (name, email))
    new_id = cur.fetchone()[0]
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({"id": new_id, "name": name, "email": email}), 201


# --- Borrowing records ---
@app.route('/borrow', methods=['POST'])
def borrow_book():
    data = request.get_json(force=True)
    member_id = data.get('member_id')
    book_id = data.get('book_id')
    book_title = data.get('book_title')
    if not member_id or not book_id or not book_title:
        return jsonify({"error": "member_id, book_id and book_title are required"}), 400
    conn = get_connection()
    cur = conn.cursor()
    cur.execute(
        "INSERT INTO borrow_records (member_id, book_id, book_title) VALUES (%s, %s, %s) RETURNING id",
        (member_id, book_id, book_title)
    )
    new_id = cur.fetchone()[0]
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({"id": new_id, "member_id": member_id, "book_id": book_id, "book_title": book_title}), 201


@app.route('/borrow/<int:record_id>/return', methods=['POST'])
def return_book(record_id):
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("UPDATE borrow_records SET returned_at = NOW() WHERE id = %s", (record_id,))
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({"returned": True})


@app.route('/borrow', methods=['GET'])
def get_borrow_records():
    conn = get_connection()
    cur = conn.cursor()
    cur.execute('''
        SELECT id, member_id, book_id, book_title, borrowed_at, returned_at
        FROM borrow_records ORDER BY borrowed_at DESC
    ''')
    rows = cur.fetchall()
    cur.close()
    conn.close()
    result = [{
        "id": r[0], "member_id": r[1], "book_id": r[2], "book_title": r[3],
        "borrowed_at": r[4].isoformat(),
        "returned_at": r[5].isoformat() if r[5] else None
    } for r in rows]
    return jsonify(result)


if __name__ == '__main__':
    init_db()
    app.run(host='0.0.0.0', port=PORT)
