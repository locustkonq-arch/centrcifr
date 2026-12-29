# CentrCifr

Aplicativo web para músicos organizarem cifras individuais por nome (em texto no padrão de compassos ou arquivo PDF), separarem repertórios em arquivos `.pdf` ou `.txt` individuais e gerarem um único PDF do repertório nomeado pela data da apresentação (`repertorio-AAAA-MM-DD.pdf`).

## Recursos principais
- **Banco de Cifras Individual**: armazenamento em SQLite (`node:sqlite`) com busca rápida sem acentos, filtros por formato (`Texto`/`PDF`) e tom.
- **Padrão Oficial de Cifras**: renderização automática no visualizador e no PDF com título `MÚSICA - TOM`, marca-textos por seção (ciano/verde/amarelo), indicações de banda e `pausa` em vermelho, deixas entre aspas em verde, compassos sublinhados com ritornelo `|: :|` em laranja e contagens de tempo em azul.
- **Ficha de Repertório**: seleção de músicas pelo nome, ordenação, capa com índice e numeração de páginas, e download em PDF único com a data escolhida.
- **Separar Cifras (PDF / TXT)**: exportação individual ou em ZIP por nome, separação automática de repertórios em texto/TXT e recorte de PDFs multipágina por intervalo de páginas.

## Rodar localmente

Requisitos: **Node.js 22.5+**

```bash
npm run build
npm start
```

Acesse: `http://localhost:3001`

## Deploy rápido (Render)

Este repositório já inclui `render.yaml` pronto para deploy automático:
1. Suba o repositório para o GitHub.
2. No [Render](https://render.com), clique em **New + → Blueprint** e conecte este repositório.
3. O Render instala as dependências, sobe a API e o front-end juntos em HTTPS e publica o endereço do seu site automaticamente.

> **Dica de persistência de dados**: no plano gratuito do Render o disco local reinicia a cada redeploy/hibernação. Para manter o banco SQLite permanente entre deploys, adicione um Persistent Disk montado em `/data` e defina `DB_PATH=/data/cifras.db`.
