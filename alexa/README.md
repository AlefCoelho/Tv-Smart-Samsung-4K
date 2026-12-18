# Skill da Alexa: Claude e ChatGPT pela voz

Fale no controle da TV: **"Alexa, abrir assistente da TV"**. Depois: **"pergunte ao Claude qual a capital da Austrália"** ou **"pergunte ao ChatGPT uma receita de bolo"**. A Alexa responde em voz alta e espera a próxima pergunta. "Parar" encerra.

A skill fica só na sua conta (modo de desenvolvimento), sem publicar na loja.

## Do que você precisa

- Conta gratuita em [developer.amazon.com](https://developer.amazon.com), com o **mesmo e-mail da Alexa da TV**.
- Chave da API da Anthropic (Claude): [console.anthropic.com](https://console.anthropic.com), em API Keys. É paga por uso.
- Chave da API da OpenAI (ChatGPT), se quiser os dois: [platform.openai.com](https://platform.openai.com), em API keys. Também é paga por uso.

As chaves são suas e secretas: cole só no console da Alexa, nunca em chat nem no GitHub.

## Passo a passo

1. Em developer.amazon.com, abra **Alexa Skills Kit** e clique em **Create Skill**.
2. Nome: `Assistente da TV`. Idioma: **Portuguese (BR)**. Tipo: **Custom**. Hospedagem: **Alexa-hosted (Node.js)**. Template: **Start from scratch**.
3. Em **Build > Interaction Model > JSON Editor**, apague tudo, cole o conteúdo de `skill-package/interactionModels/custom/pt-BR.json`, clique em **Save** e depois em **Build skill**.
4. Na aba **Code**:
   - Substitua `index.js` e `package.json` pelos arquivos da pasta `lambda/`.
   - Crie um arquivo novo `chaves.js` (botão de novo arquivo, dentro de `lambda`) com o conteúdo de `chaves.example.js` e cole as suas chaves no lugar do texto.
   - Clique em **Save** e depois em **Deploy**.
5. Na aba **Test**, mude de *Off* para **Development**. Digite `abrir assistente da tv` para testar.
6. Pronto: no controle da TV, segure o botão da Alexa e fale.

## Ajustes

- Resposta lenta (a Alexa desiste depois de uns 8 segundos)? Em `index.js`, troque `claude-opus-5-5` por `claude-haiku-5-5`, que é mais rápido e mais barato.
- O nome do modelo do ChatGPT fica em `OPENAI_MODEL`. Confira o atual em platform.openai.com/docs/models.
