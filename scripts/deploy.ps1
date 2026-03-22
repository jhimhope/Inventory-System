# PowerShell deployment script for Inventory System
# Usage: .\scripts\deploy.ps1 [environment]

param(
    [string]$Environment = "production"
)

$ErrorActionPreference = "Stop"

# Configuration
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectDir = Split-Path -Parent $ScriptDir

Write-Host "🚀 Starting deployment for environment: $Environment" -ForegroundColor Green

# Function to check if command exists
function Test-Command {
    param([string]$Command)
    try {
        Get-Command $Command -ErrorAction Stop | Out-Null
        return $true
    }
    catch {
        return $false
    }
}

# Check prerequisites
Write-Host "📋 Checking prerequisites..." -ForegroundColor Yellow

if (-not (Test-Command "docker")) {
    Write-Host "❌ Docker is not installed" -ForegroundColor Red
    exit 1
}

if (-not (Test-Command "docker-compose")) {
    Write-Host "❌ Docker Compose is not installed" -ForegroundColor Red
    exit 1
}

Write-Host "✅ Prerequisites check passed" -ForegroundColor Green

# Navigate to project directory
Set-Location $ProjectDir

# Environment-specific configuration
switch ($Environment) {
    "development" {
        $EnvFile = ".env"
        $ComposeFile = "docker-compose.yml"
    }
    "staging" {
        $EnvFile = ".env.staging"
        $ComposeFile = "docker-compose.staging.yml"
    }
    "production" {
        $EnvFile = ".env.production"
        $ComposeFile = "docker-compose.yml"
    }
    default {
        Write-Host "❌ Unknown environment: $Environment" -ForegroundColor Red
        Write-Host "Valid environments: development, staging, production" -ForegroundColor Yellow
        exit 1
    }
}

# Check if environment file exists
if (-not (Test-Path $EnvFile)) {
    Write-Host "⚠️  Environment file $EnvFile not found" -ForegroundColor Yellow
    if (Test-Path ".env.docker") {
        Write-Host "📋 Copying .env.docker to $EnvFile" -ForegroundColor Yellow
        Copy-Item ".env.docker" $EnvFile
        Write-Host "⚠️  Please review and update $EnvFile with your specific configuration" -ForegroundColor Yellow
        Write-Host "❌ Deployment stopped. Please configure $EnvFile and run again." -ForegroundColor Red
        exit 1
    }
    else {
        Write-Host "❌ No environment configuration found" -ForegroundColor Red
        exit 1
    }
}

# Load environment variables
Write-Host "🔍 Validating environment configuration..." -ForegroundColor Yellow

$EnvVars = @{}
Get-Content $EnvFile | ForEach-Object {
    if ($_ -match '^([^#][^=]+)=(.*)$') {
        $EnvVars[$matches[1]] = $matches[2]
    }
}

# Validate required environment variables
$RequiredVars = @("MONGODB_URI", "JWT_SECRET")

if ($Environment -eq "production") {
    $RequiredVars += "MONGO_ROOT_PASSWORD"
}

foreach ($var in $RequiredVars) {
    if (-not $EnvVars.ContainsKey($var) -or [string]::IsNullOrEmpty($EnvVars[$var])) {
        Write-Host "❌ Required environment variable $var is not set" -ForegroundColor Red
        exit 1
    }
}

# Check JWT secret strength for production
if ($Environment -eq "production" -and $EnvVars["JWT_SECRET"].Length -lt 32) {
    Write-Host "❌ JWT_SECRET must be at least 32 characters long in production" -ForegroundColor Red
    exit 1
}

Write-Host "✅ Environment validation passed" -ForegroundColor Green

# Build and deploy
Write-Host "🔨 Building application..." -ForegroundColor Yellow

# Build Docker image
& docker-compose -f $ComposeFile --env-file $EnvFile build
if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Build failed" -ForegroundColor Red
    exit 1
}

Write-Host "✅ Build completed" -ForegroundColor Green

# Stop existing containers
Write-Host "🛑 Stopping existing containers..." -ForegroundColor Yellow
& docker-compose -f $ComposeFile --env-file $EnvFile down

# Start services
Write-Host "🚀 Starting services..." -ForegroundColor Yellow
& docker-compose -f $ComposeFile --env-file $EnvFile up -d
if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Failed to start services" -ForegroundColor Red
    exit 1
}

# Wait for services to be ready
Write-Host "⏳ Waiting for services to be ready..." -ForegroundColor Yellow

# Wait for database
Write-Host "📊 Waiting for database..." -ForegroundColor Yellow
$timeout = 60
$counter = 0

while ($counter -lt $timeout) {
    try {
        & docker-compose -f $ComposeFile --env-file $EnvFile exec -T mongodb mongosh --eval "db.adminCommand('ping')" 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) {
            Write-Host "✅ Database is ready" -ForegroundColor Green
            break
        }
    }
    catch {
        # Continue waiting
    }
    
    $counter++
    Start-Sleep 1
    
    if ($counter -eq $timeout) {
        Write-Host "❌ Database failed to start within $timeout seconds" -ForegroundColor Red
        & docker-compose -f $ComposeFile --env-file $EnvFile logs mongodb
        exit 1
    }
}

# Wait for application
Write-Host "🖥️  Waiting for application..." -ForegroundColor Yellow
$AppPort = if ($EnvVars.ContainsKey("APP_PORT")) { $EnvVars["APP_PORT"] } else { "3000" }
$timeout = 120
$counter = 0

while ($counter -lt $timeout) {
    try {
        $response = Invoke-WebRequest -Uri "http://localhost:$AppPort/ready" -UseBasicParsing -TimeoutSec 1 -ErrorAction SilentlyContinue
        if ($response.StatusCode -eq 200) {
            Write-Host "✅ Application is ready" -ForegroundColor Green
            break
        }
    }
    catch {
        # Continue waiting
    }
    
    $counter++
    Start-Sleep 1
    
    if ($counter -eq $timeout) {
        Write-Host "❌ Application failed to start within $timeout seconds" -ForegroundColor Red
        & docker-compose -f $ComposeFile --env-file $EnvFile logs inventory-app
        exit 1
    }
}

# Run health check
Write-Host "🏥 Running health check..." -ForegroundColor Yellow
try {
    $healthResponse = Invoke-WebRequest -Uri "http://localhost:$AppPort/health" -UseBasicParsing -TimeoutSec 10
    if ($healthResponse.StatusCode -eq 200) {
        Write-Host "✅ Health check passed" -ForegroundColor Green
    }
    else {
        throw "Health check returned status code: $($healthResponse.StatusCode)"
    }
}
catch {
    Write-Host "❌ Health check failed: $($_.Exception.Message)" -ForegroundColor Red
    & docker-compose -f $ComposeFile --env-file $EnvFile logs inventory-app
    exit 1
}

# Show deployment status
Write-Host ""
Write-Host "🎉 Deployment completed successfully!" -ForegroundColor Green
Write-Host ""
Write-Host "📊 Service Status:" -ForegroundColor Yellow
& docker-compose -f $ComposeFile --env-file $EnvFile ps

Write-Host ""
Write-Host "🔗 Service URLs:" -ForegroundColor Yellow
Write-Host "  Application: http://localhost:$AppPort"
Write-Host "  Health Check: http://localhost:$AppPort/health"
Write-Host "  API Documentation: http://localhost:$AppPort/api"

if ($EnvVars.ContainsKey("MONGO_EXPRESS_PORT")) {
    Write-Host "  MongoDB Admin: http://localhost:$($EnvVars['MONGO_EXPRESS_PORT'])"
}

Write-Host ""
Write-Host "📋 Useful Commands:" -ForegroundColor Yellow
Write-Host "  View logs: docker-compose -f $ComposeFile --env-file $EnvFile logs -f"
Write-Host "  Stop services: docker-compose -f $ComposeFile --env-file $EnvFile down"
Write-Host "  Restart services: docker-compose -f $ComposeFile --env-file $EnvFile restart"
Write-Host ""

# Show deployment info
Write-Host "📄 Deployment Information:" -ForegroundColor Yellow
try {
    $deployInfo = Invoke-WebRequest -Uri "http://localhost:$AppPort/info" -UseBasicParsing -TimeoutSec 5
    $deployInfo.Content | ConvertFrom-Json | ConvertTo-Json -Depth 10
}
catch {
    Write-Host "Could not retrieve deployment information: $($_.Exception.Message)" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "✨ Deployment complete!" -ForegroundColor Green