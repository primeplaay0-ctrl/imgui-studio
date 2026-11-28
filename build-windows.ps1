$ErrorActionPreference = 'Stop'

pnpm install --frozen-lockfile
pnpm run build

cmake -S native-preview -B native-preview/build -G "Visual Studio 17 2022" -A x64
cmake --build native-preview/build --config Release

Push-Location desktop-shell
pnpm install
pnpm run dist
Pop-Location

Write-Host "Installer generated at desktop-shell/release/ImGui-Studio-Setup-0.1.0.exe"
