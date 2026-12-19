// Skill da Alexa: "Alexa, abrir assistente da TV", depois "pergunte ao Claude ..." ou "pergunte ao ChatGPT ...".
const Alexa = require('ask-sdk-core');
const Anthropic = require('@anthropic-ai/sdk');

let chaves = {};
try { chaves = require('./chaves.js'); } catch (e) { /* sem arquivo: usa as variáveis de ambiente */ }
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY || chaves.anthropic;
const OPENAI_KEY = process.env.OPENAI_API_KEY || chaves.openai;

// Troque por 'claude-haiku-5-5' se quiser respostas mais rápidas e mais baratas.
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
// Confira o nome do modelo atual em platform.openai.com/docs/models.
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

// A Alexa espera a resposta em cerca de 8 segundos.
const TIMEOUT_MS = 7000;
const MAX_TURNS = 6;

const SYSTEM = 'Você responde por voz numa TV, em português do Brasil. ' +
  'Responda em no máximo três frases curtas, sem listas, sem markdown e sem emojis, ' +
  'porque o texto vai ser falado em voz alta.';

const claude = ANTHROPIC_KEY ? new Anthropic({ apiKey: ANTHROPIC_KEY, timeout: TIMEOUT_MS, maxRetries: 0 }) : null;

async function askClaude(history) {
  if (!claude) return 'A chave da Anthropic não está configurada na skill.';
  const response = await claude.beta.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 1000,
    system: SYSTEM,
    output_config: { effort: 'low' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: history,
  });
  if (response.stop_reason === 'refusal') return 'O Claude preferiu não responder essa pergunta.';
  return response.content.filter((b) => b.type === 'text').map((b) => b.text).join(' ').trim();
}

async function askChatGpt(history) {
  if (!OPENAI_KEY) return 'A chave da OpenAI não está configurada na skill.';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + OPENAI_KEY },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        max_tokens: 300,
        messages: [{ role: 'system', content: SYSTEM }].concat(history),
      }),
      signal: controller.signal,
    });
    if (!res.ok) return 'O ChatGPT respondeu com erro ' + res.status + '.';
    const data = await res.json();
    return ((data.choices && data.choices[0] && data.choices[0].message.content) || '').trim();
  } finally {
    clearTimeout(timer);
  }
}

function speakable(text) {
  return (text || 'Não recebi resposta.').replace(/[*#_`>]/g, '').replace(/&/g, ' e ').replace(/</g, ' ');
}

function makeHandler(intentName, who, ask) {
  return {
    canHandle(input) {
      return Alexa.getRequestType(input.requestEnvelope) === 'IntentRequest' &&
        Alexa.getIntentName(input.requestEnvelope) === intentName;
    },
    async handle(input) {
      const question = Alexa.getSlotValue(input.requestEnvelope, 'pergunta');
      if (!question) {
        return input.responseBuilder.speak('O que você quer perguntar ao ' + who + '?').reprompt('Pode falar.').getResponse();
      }
      const attrs = input.attributesManager.getSessionAttributes();
      const key = 'historico_' + who;
      const history = (attrs[key] || []).concat([{ role: 'user', content: question }]);
      let answer;
      try {
        answer = await ask(history);
      } catch (e) {
        console.log('erro ao perguntar ao ' + who + ': ' + (e && e.name));
        answer = 'O ' + who + ' demorou demais ou deu erro. Tente uma pergunta mais curta.';
      }
      attrs[key] = history.concat([{ role: 'assistant', content: answer }]).slice(-MAX_TURNS * 2);
      input.attributesManager.setSessionAttributes(attrs);
      return input.responseBuilder.speak(speakable(answer)).reprompt('Quer perguntar mais alguma coisa?').getResponse();
    },
  };
}

const LaunchHandler = {
  canHandle(input) { return Alexa.getRequestType(input.requestEnvelope) === 'LaunchRequest'; },
  handle(input) {
    const text = 'Assistente aberto. Diga, por exemplo: pergunte ao Claude, ou pergunte ao ChatGPT, e a sua pergunta.';
    return input.responseBuilder.speak(text).reprompt('O que você quer perguntar?').getResponse();
  },
};

const HelpHandler = {
  canHandle(input) {
    return Alexa.getRequestType(input.requestEnvelope) === 'IntentRequest' &&
      Alexa.getIntentName(input.requestEnvelope) === 'AMAZON.HelpIntent';
  },
  handle(input) {
    return input.responseBuilder.speak('Diga: pergunte ao Claude, e a pergunta. Ou: pergunte ao ChatGPT, e a pergunta.')
      .reprompt('O que você quer perguntar?').getResponse();
  },
};

const StopHandler = {
  canHandle(input) {
    if (Alexa.getRequestType(input.requestEnvelope) !== 'IntentRequest') return false;
    const name = Alexa.getIntentName(input.requestEnvelope);
    return name === 'AMAZON.StopIntent' || name === 'AMAZON.CancelIntent' || name === 'AMAZON.NavigateHomeIntent';
  },
  handle(input) { return input.responseBuilder.speak('Até mais!').withShouldEndSession(true).getResponse(); },
};

const FallbackHandler = {
  canHandle(input) {
    return Alexa.getRequestType(input.requestEnvelope) === 'IntentRequest' &&
      Alexa.getIntentName(input.requestEnvelope) === 'AMAZON.FallbackIntent';
  },
  handle(input) {
    return input.responseBuilder.speak('Não entendi. Comece com: pergunte ao Claude, ou pergunte ao ChatGPT.')
      .reprompt('O que você quer perguntar?').getResponse();
  },
};

const SessionEndedHandler = {
  canHandle(input) { return Alexa.getRequestType(input.requestEnvelope) === 'SessionEndedRequest'; },
  handle(input) { return input.responseBuilder.getResponse(); },
};

const ErrorHandler = {
  canHandle() { return true; },
  handle(input, error) {
    console.log('erro: ' + (error && error.message));
    return input.responseBuilder.speak('Algo deu errado. Tente de novo.').reprompt('O que você quer perguntar?').getResponse();
  },
};

exports.handler = Alexa.SkillBuilders.custom()
  .addRequestHandlers(
    LaunchHandler,
    makeHandler('PerguntarClaudeIntent', 'Claude', askClaude),
    makeHandler('PerguntarChatGptIntent', 'ChatGPT', askChatGpt),
    HelpHandler,
    StopHandler,
    FallbackHandler,
    SessionEndedHandler
  )
  .addErrorHandlers(ErrorHandler)
  .lambda();
