# ImGui Studio Desktop

O shell desktop empacota o editor visual em Electron e inicia o preview nativo DirectX 11 quando o executável estiver presente.

Na máquina Windows:

```powershell
pnpm install
pnpm run build
cmake -S native-preview -B native-preview/build -G "Visual Studio 17 2022" -A x64
cmake --build native-preview/build --config Release
cd desktop-shell
pnpm install
pnpm run dist
```

O instalador será criado em `desktop-shell/release/ImGui-Studio-Setup-0.1.0.exe`.

O shell desativa Node integration e mantém o editor isolado. O preview é um processo separado e seguro: não injeta, não faz hook e não acessa memória de outro processo.
