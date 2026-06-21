# ============================================================================
# PlotPilot 数据库 Schema 迁移脚本 (Windows PowerShell)
# 用法: .\scripts\migrate-schema.ps1 [-Host 192.168.31.168] [-Port 5433] [-Db superlink] [-User postgres]
# ============================================================================

param(
    [string]$Host = "192.168.31.168",
    [string]$Port = "5433",
    [string]$Db = "superlink",
    [string]$User = "postgres"
)

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir
$SchemaFile = Join-Path $ProjectRoot "plotpilot-postgresql-schema.sql"
$PgvectorFile = Join-Path $ProjectRoot "sql" "pgvector-migration.sql"

Write-Host "============================================" -ForegroundColor Cyan
Write-Host " PlotPilot DB Migration" -ForegroundColor Cyan
Write-Host " Target: ${Host}:${Port}/${Db}" -ForegroundColor Cyan
Write-Host " User:   ${User}" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan

$env:PGPASSWORD = Read-Host -Prompt "PostgreSQL password for ${User}" -AsSecureString | 
    ForEach-Object { [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($_)) }

Write-Host ""
Write-Host "[1/2] Applying pgvector extension..." -ForegroundColor Yellow
$result = & psql -h $Host -p $Port -U $User -d $Db -f $PgvectorFile 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host "WARNING: pgvector extension setup may require superuser. Continuing..." -ForegroundColor Yellow
    Write-Host $result
}

Write-Host ""
Write-Host "[2/2] Applying main schema..." -ForegroundColor Yellow
$result = & psql -h $Host -p $Port -U $User -d $Db -f $SchemaFile 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR during migration:" -ForegroundColor Red
    Write-Host $result
    exit 1
}

Write-Host ""
Write-Host "============================================" -ForegroundColor Green
Write-Host " Migration completed successfully!" -ForegroundColor Green
Write-Host "============================================" -ForegroundColor Green

$env:PGPASSWORD = $null
