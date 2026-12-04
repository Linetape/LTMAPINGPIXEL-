<p align="center"><img src="build/logo.png" alt="LTPIXEL" width="420"></p>

# LTPIXEL

Sistema de controle pixel a pixel de fita LED por Art-Net.

- **Rede** — encontra os controladores Art-Net (ArtPoll), configura nome, universos (ArtAddress) e IP (ArtIpProg), e sequencia universos e IPs de vários dispositivos de uma vez.
- **Patch** — matriz, linha, retângulo, círculo e desenho livre, com quantidade de pixels, destino, universo, canal e ordem de cor por elemento.
- **Ao vivo** — dois decks (A/B) com bancos de cenas, camadas de efeito com mistura e opacidade, crossfader com tempo e tipo de fade, três prévias (A, B e saída), 27 efeitos prontos e editor para criar novos.

## Como abrir (Windows)

1. Instale o [Node.js](https://nodejs.org) (LTS).
2. `Abrir-programa.bat` — abre em janela própria (na primeira vez baixa os componentes).
3. `Gerar-exe.bat` — gera o `.exe` na pasta `dist`, para levar a outros computadores.

Também há `Abrir-no-navegador.bat` e `Abrir-para-celular.bat`. Detalhes em `LEIA-ME.txt`.

## Arquivos

- `server.js` — motor Art-Net (descoberta, configuração, saída ArtDmx) e servidor da interface; sem dependências.
- `public/effects.js` — efeitos, geração de pixels e endereçamento (usado pelo motor e pela interface).
- `public/index.html` — interface.
- `main.js` — janela do programa (Electron).

## Atualização automática

O programa de janela consulta a última versão publicada em *Releases* ao abrir, baixa o pacote `atualizacao.json` e passa a usá-lo depois de reiniciar (aba Rede → Programa). Nada reinicia sozinho.

Para publicar uma versão nova: aumente `version` no `package.json` e envie para o ramo `main`. O GitHub Actions testa, gera o programa e publica a versão. `minShell` no `package.json` é a menor versão do programa instalado capaz de receber a atualização; só mude quando `main.js` ou o Electron precisarem mudar.
