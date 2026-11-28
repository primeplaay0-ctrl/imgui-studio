# ImGui Studio — ToDo

- [x] Importação de uma pasta de projeto ou arquivo ZIP contendo Dear ImGui, com área de upload visual e indicação do estado da importação.
- [x] Análise inicial da estrutura do projeto, identificando arquivos relevantes de código, recursos e possíveis componentes Dear ImGui.
- [x] Canvas central com prévia visual da interface e grade de alinhamento para edição direta.
- [x] Seleção de janelas, painéis e widgets diretamente no canvas, com destaque visual do elemento ativo.
- [x] Movimentação e redimensionamento de componentes por arrastar e soltar, mantendo posição e dimensões editáveis.
- [x] Remoção de componentes selecionados com ação explícita e possibilidade de desfazer.
- [x] Painel de propriedades para personalizar texto, posição, tamanho, cores, espaçamentos, visibilidade e outras propriedades compatíveis.
- [x] Árvore de arquivos do projeto para navegar, selecionar e inspecionar os arquivos importados.
- [x] Histórico de alterações com desfazer e refazer para as edições visuais realizadas.
- [x] Exportação do projeto/configuração editada em um arquivo ou ZIP para continuar o desenvolvimento no ambiente original.
- [x] Geração de uma camada C++ standalone com as posições e widgets editados.
- [x] Preview nativo Windows com Dear ImGui + Win32 + DirectX 11, sem injeção, hooks, drivers ou acesso a outro processo.
- [ ] Empacotamento do editor completo em instalador desktop Windows e sincronização do layout JSON com o preview nativo.
- [ ] Gerar patch opcional nos arquivos C++ originais preservando a hierarquia de BeginChild e páginas detectadas.
