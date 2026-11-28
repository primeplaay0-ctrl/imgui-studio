$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectRoot
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()

function Require-Command([string]$name, [string]$hint) {
  if (-not (Get-Command $name -ErrorAction SilentlyContinue)) {
    throw "Comando '$name' não encontrado. $hint"
  }
}

function Get-VisualStudioGenerator {
  $help = (cmake --help | Out-String)
  foreach ($candidate in @('Visual Studio 18 2026', 'Visual Studio 17 2022', 'Visual Studio 16 2019')) {
    if ($help -match [regex]::Escape($candidate)) { return $candidate }
  }
  throw "Nenhum gerador Visual Studio compatível foi encontrado no CMake. Atualize o CMake para reconhecer o Visual Studio instalado.`n$help"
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
  $generator = Get-VisualStudioGenerator
  Write-Host "Gerador detectado: $generator" -ForegroundColor Cyan
  $nativeBuild = Join-Path $projectRoot "native-preview\build"
  $cacheFile = Join-Path $nativeBuild "CMakeCache.txt"
  if (Test-Path $cacheFile) {
    $cachedGenerator = Select-String -Path $cacheFile -Pattern '^CMAKE_GENERATOR:INTERNAL=(.*)$' | Select-Object -First 1
    if ($cachedGenerator -and $cachedGenerator.Matches.Groups[1].Value -ne $generator) {
      Write-Host "Cache CMake antigo detectado ($($cachedGenerator.Matches.Groups[1].Value)); limpando..." -ForegroundColor Yellow
      Remove-Item $nativeBuild -Recurse -Force
    }
  }
  cmake -S native-preview -B $nativeBuild -G $generator -A x64
  if ($LASTEXITCODE -ne 0) { throw "CMake não conseguiu configurar o Visual Studio detectado ou o Windows SDK" }

  Write-Host "[4/7] Compilando o preview nativo..." -ForegroundColor Yellow
  cmake --build $nativeBuild --config Release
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

  $installer = Join-Path $shell "release\ImGui-Studio-Setup-0.2.0.exe"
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
