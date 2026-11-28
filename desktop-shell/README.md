# ImGui Studio Desktop

O shell desktop empacota o editor visual em Electron e inicia o preview nativo DirectX 11 dentro da janela principal quando o executável estiver presente. O preview recebe o HWND do Electron e usa uma janela filha Win32, portanto não abre uma segunda janela independente.

Depois de instalado, o editor tenta carregar automaticamente a versão publicada mais recente pela internet. Assim, atualizações da interface, importação e exportação podem ser publicadas sem recompilar o instalador. Se estiver sem internet, ele usa a cópia local incluída no instalador. O preview nativo DirectX só precisa de uma nova compilação quando o código C++ nativo mudar.

Na máquina Windows, a forma recomendada é abrir o PowerShell na raiz do projeto e executar:

```powershell
.\build-windows.bat
```

O arquivo `.bat` mantém a janela aberta e mostra o erro caso alguma dependência esteja faltando. Também é possível executar `.\build-windows.ps1` diretamente no PowerShell.

O instalador será criado em `desktop-shell/release/ImGui-Studio-Setup-0.2.4.exe`.

O shell desativa Node integration e mantém o editor isolado. O preview é um processo separado e seguro: não injeta, não faz hook e não acessa memória de outro processo.
