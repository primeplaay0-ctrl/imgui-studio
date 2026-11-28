$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectRoot

function Require-Command([string]$name, [string]$hint) {
  if (-not (Get-Command $name -ErrorAction SilentlyContinue)) {
    throw "Comando '$name' não encontrado. $hint"
  }
}

try {
  Write-Host "=== ImGui Studio Windows Builder ===" -ForegroundColor Cyan
  Write-Host "Pasta: $projectRoot"
  Write-Host ""

  Require-Command "node" "Instale o Node.js LTS em https://nodejs.org/ e abra um novo terminal"
  Require-Command "npm" "O npm não foi encontrado no PATH. Reinstale o Node.js LTS e abra um novo terminal"
  Require-Command "cmake" "Instale o CMake e marque 'Add CMake to PATH' no instalador"
  Require-Command "git" "Instale o Git for Windows"

  Write-Host "[1/7] Instalando dependências do editor com npm..." -ForegroundColor Yellow
  npm install
  if ($LASTEXITCODE -ne 0) { throw "npm install falhou com código $LASTEXITCODE" }

  Write-Host "[2/7] Gerando o editor web..." -ForegroundColor Yellow
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "npm run build falhou com código $LASTEXITCODE" }

  Write-Host "[3/7] Configurando o preview DirectX 11..." -ForegroundColor Yellow
  cmake -S native-preview -B native-preview/build -G "Visual Studio 17 2022" -A x64
  if ($LASTEXITCODE -ne 0) { throw "CMake não encontrou o Visual Studio 2022 ou o Windows SDK" }

  Write-Host "[4/7] Compilando o preview nativo..." -ForegroundColor Yellow
  cmake --build native-preview/build --config Release
  if ($LASTEXITCODE -ne 0) { throw "A compilação C++ DirectX falhou. Veja o erro acima" }

  $preview = Join-Path $projectRoot "native-preview\build\Release\imgui-studio-preview.exe"
  if (-not (Test-Path $preview)) { throw "O executável não foi encontrado em $preview" }

  Write-Host "[5/7] Preparando os arquivos do instalador..." -ForegroundColor Yellow
  $shell = Join-Path $projectRoot "desktop-shell"
  New-Item -ItemType Directory -Force (Join-Path $shell "editor-dist") | Out-Null
  Copy-Item (Join-Path $projectRoot "dist\*") (Join-Path $shell "editor-dist") -Recurse -Force
  Copy-Item $preview (Join-Path $shell "native-preview-preview.exe") -Force

  Write-Host "[6/7] Instalando dependências do shell desktop com npm..." -ForegroundColor Yellow
  Push-Location $shell
  npm install
  if ($LASTEXITCODE -ne 0) { throw "npm install do shell Electron falhou com código $LASTEXITCODE" }

  Write-Host "[7/7] Criando o instalador NSIS..." -ForegroundColor Yellow
  npm run dist
  if ($LASTEXITCODE -ne 0) { throw "electron-builder falhou com código $LASTEXITCODE" }
  Pop-Location

  $installer = Join-Path $shell "release\ImGui-Studio-Setup-0.1.0.exe"
  if (-not (Test-Path $installer)) { throw "O instalador não foi encontrado em $installer" }
  Write-Host ""
  Write-Host "SUCESSO: $installer" -ForegroundColor Green
}
catch {
  Write-Host ""
  Write-Host "ERRO: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "Se você abriu o arquivo com duplo clique, esta mensagem explica por que o processo parou." -ForegroundColor Yellow
  exit 1
}
finally {
  if (Get-Variable -Name shell -ErrorAction SilentlyContinue) { Pop-Location -ErrorAction SilentlyContinue }
  Write-Host ""
  Read-Host "Pressione ENTER para fechar"
}
