# Como contribuir

## Regra principal: a `main` é o site no ar

Tudo que entra na branch `main` é publicado automaticamente em https://eye-storm.pages.dev/.
Por isso **ninguém envia direto para a `main`**. Toda mudança passa por branch e Pull Request.

## Fluxo

1. Atualize a `main` e crie uma branch para a mudança:
   ```bash
   git switch main && git pull
   git switch -c feature/nome-curto     # ou fix/nome-curto
   ```
2. Trabalhe, rode os testes e confira o site localmente:
   ```bash
   npm test
   npm run web    # http://localhost:8788
   ```
3. Envie a branch e abra um Pull Request para a `main`:
   ```bash
   git push -u origin feature/nome-curto
   ```
4. O Cloudflare Pages publica uma **prévia** da branch num endereço próprio
   (ex.: `feature-nome-curto.eye-storm.pages.dev`). O link aparece no Pull Request.
5. Depois da revisão e aprovação, o PR entra na `main` e vai para o ar.

## Versões

Versões estáveis são marcadas com tags (`v1.0`, `v1.1`, ...) e aparecem em *Releases* no GitHub.
A `v1.0` é a primeira versão publicada (replay Tupanciretã + tempo real).

## Worker (servidor)

O Worker em `workers/eye-storm/` **não** é publicado pelo GitHub: só vai ao ar quando o dono do projeto roda
`wrangler deploy`. Mudanças nessa pasta podem ser propostas por PR normalmente, mas indique no PR que o
Worker precisa ser republicado (e se há migração de banco nova em `migrations/`).

## Regras do projeto (resumo do CLAUDE.md)

- Tudo em plano gratuito. Nunca ativar plano pago ou cadastrar cartão.
- Textos da interface em português do Brasil. Horários exibidos em BRT (UTC-3); internamente UTC.
- Leitor GLM: usar `src/glm/hdf5-mini.js` (não trocar por bibliotecas netCDF).
- Falha de dados = estado "SEM DADOS" visível, nunca "sem risco".
- Os testes do replay (`npm test`) precisam continuar passando.
- Nunca commitar segredos (chaves, tokens, `.dev.vars`, `.env`).
- Leia `docs/CONTEXTO.md` antes de mudanças grandes.
