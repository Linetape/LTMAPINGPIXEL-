# Pixel Line Tape

Sistema de controle pixel a pixel de fita LED por Art-Net.

- **Rede** — encontra os controladores Art-Net (ArtPoll), configura nome, universos (ArtAddress) e IP (ArtIpProg), e sequencia universos e IPs de vários dispositivos de uma vez.
- **Patch** — matriz, linha, retângulo, círculo e desenho livre, com quantidade de pixels, destino, universo, canal e ordem de cor por elemento.
- **Efeitos** — 27 efeitos prontos com ajustes, e editor para criar novos.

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
