# ImGui Studio Native Preview

Este é o preview desktop nativo do ImGui Studio para Windows. Ele usa Dear ImGui, Win32 e DirectX 11 diretamente para renderizar os controles, sem reproduzir o canvas via HTML.

## Segurança

O preview é independente. Ele não injeta DLL, não cria hooks, não lê ou escreve memória de outro processo, não usa drivers e não executa o código importado do projeto. O ZIP é analisado pelo editor e o layout é recriado como uma camada visual segura.

## Requisitos

- Windows 10 ou 11
- Visual Studio 2022 com o workload **Desktop development with C++**
- CMake 3.24+
- Git
- SDK do Windows com DirectX 11

## Compilar

No PowerShell, a partir desta pasta:

```powershell
cmake -S . -B build -G "Visual Studio 17 2022" -A x64
cmake --build build --config Release
.\build\Release\imgui-studio-preview.exe
```

O CMake baixa Dear ImGui em uma etapa de configuração. O executável fica em `build/Release/imgui-studio-preview.exe`.

## Relação com o editor

O editor web continua responsável por importar o ZIP/pasta, identificar chamadas ImGui, editar layers e gerar C++. O arquivo C++ exportado pode ser usado no projeto legítimo do usuário. Este preview nativo é uma base segura para renderização DirectX e pode receber o layout serializado pelo editor em uma próxima etapa.
