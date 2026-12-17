#!/bin/bash
# Test du workspace endpoint
echo "=== Test Workspace ==="
curl -s "http://localhost:8080/api/v1/app/workspace?stationId=a5726147-8126-49ba-a67b-00a5b09792f0" | jq '.workspace | {bays: .bays | length, packages: .packages | length, tickets: .tickets | length}'