# GroqVoice Desktop

Aplicativo Electron para gravar audio, transcrever pela API da Groq e copiar ou colar o texto no Windows.

## Requisitos

- Node.js 20 ou superior
- Windows para colagem automatica
- API key da Groq

## Comandos

```bash
npm install
npm start
npm run lint
npm run typecheck
npm test
npm run package
```

## Uso

1. Inicie o app com `npm start`.
2. Abra as configuracoes pela engrenagem.
3. Informe a API key da Groq e salve.
4. Use `Control+Space` ou o botao de microfone para iniciar e parar a gravacao.

Quando `Colar automatico` estiver ativo, o texto transcrito e colocado na area de transferencia e o app envia `Ctrl+V` para a janela ativa no Windows. Quando estiver desativado, o texto fica apenas copiado.

## Seguranca da API key

A API key e salva pelo processo principal usando `safeStorage` do Electron. Preferencias nao sensiveis continuam no `localStorage` do renderer. Versoes antigas que tenham a chave em `localStorage` sao migradas quando a tela de configuracoes abre.

## Troubleshooting

- Se `npm run package` falhar com `EPERM` em `.vite/build/*.js`, feche instancias abertas do GroqVoice Desktop e rode novamente.
- Se o atalho falhar ao salvar, provavelmente outro aplicativo ja registrou a combinacao.
- Se o microfone falhar, confira a permissao de microfone do Windows para aplicativos desktop.
- Se a transcricao demorar demais, o app cancela a chamada depois de 45 segundos.
