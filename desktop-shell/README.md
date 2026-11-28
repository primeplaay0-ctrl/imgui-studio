# ImGui Studio Desktop

O shell desktop empacota o editor visual em Electron e inicia o preview nativo DirectX 11 quando o executável estiver presente.

Na máquina Windows, a forma recomendada é abrir o PowerShell na raiz do projeto e executar:

```powershell
.\build-windows.bat
```

O arquivo `.bat` mantém a janela aberta e mostra o erro caso alguma dependência esteja faltando. Também é possível executar `.uild-windows.ps1` diretamente no PowerShell.

O instalador será criado em `desktop-shell/release/ImGui-Studio-Setup-0.1.0.exe`.

O shell desativa Node integration e mantém o editor isolado. O preview é um processo separado e seguro: não injeta, não faz hook e não acessa memória de outro processo.
