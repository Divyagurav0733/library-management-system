#!/bin/sh
echo "window.GATEWAY_URL = \"${GATEWAY_URL}\";" > /usr/share/nginx/html/config.js
exec nginx -g "daemon off;"
