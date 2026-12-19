# DataMind AI — Claude Code Skills

Este pacote contém oito skills locais para o Claude Code:

- python-expert
- data-science
- machine-learning
- frontend-design
- backend-architecture
- database-design
- software-testing
- google-adk

## Instalação

1. Extraia o ZIP na raiz do repositório DataMind AI.
2. Garanta que a estrutura final seja `.claude/skills/<nome-da-skill>/SKILL.md`.
3. Se a pasta `.claude/skills` já existir, mescle as pastas sem apagar suas skills existentes.
4. Reinicie o Claude Code ou abra uma nova sessão para garantir que ele releia as skills.

## Uso

O Claude Code pode selecionar skills com base na descrição e na tarefa. Para invocar uma skill explicitamente, use `/` e escolha o nome da skill quando ela aparecer na lista de comandos disponíveis.

As skills orientam o Claude Code durante o desenvolvimento. Elas não são os agentes que serão executados dentro do DataMind AI.
