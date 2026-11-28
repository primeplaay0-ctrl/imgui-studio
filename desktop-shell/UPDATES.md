# Atualizações completas

O instalador usa `electron-updater` com o provedor GitHub e o repositório público `primeplaay0-ctrl/imgui-studio`.

O workflow `.github/workflows/release.yml` compila o editor web, o preview DirectX 11 e o instalador NSIS no Windows. Para publicar uma nova versão:

```powershell
git tag v0.2.4
git push origin v0.2.4
```

O GitHub Actions cria os assets da release. O aplicativo instalado verifica as releases ao iniciar, baixa a versão completa em segundo plano e oferece reinicialização para instalar o novo editor, o shell Electron e o executável DirectX juntos. O preview DirectX é iniciado como uma janela filha dentro da janela principal do ImGui Studio.

A versão do aplicativo precisa ser incrementada em `desktop-shell/package.json` antes de criar a próxima tag. O primeiro instalador com `electron-updater` precisa ser instalado manualmente; versões antigas não possuem o código do atualizador.
