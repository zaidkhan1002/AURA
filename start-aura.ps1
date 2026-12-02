# Launch AURA Ecosystem (AI Service + Backend + Frontend)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\ai-service'; python -m uvicorn app.main:app --host 127.0.0.1 --port 8001"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\backend'; npx prisma migrate deploy; npm run seed; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\frontend'; npm run dev"

Write-Host "AURA services starting:"
Write-Host "  AI Service : http://127.0.0.1:8001/ai/v1/health"
Write-Host "  Backend API: http://127.0.0.1:4000/api/v1/health"
Write-Host "  Frontend UI: http://localhost:5173"
