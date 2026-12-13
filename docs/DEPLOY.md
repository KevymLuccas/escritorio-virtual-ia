# Publicar em um servidor

Guia genérico para colocar o Escritório Virtual de IA no ar. Um único processo Node serve a API,
o WebSocket (`/ws`) e o escritório 3D já compilado, na porta `8787` (variável `PORT`).

## 1. Docker (recomendado)

```bash
cp .env.example .env        # troque ADMIN_PASSWORD (obrigatório)
docker compose up -d --build
```

- A imagem compila o cliente e roda o servidor com Node 24.
- Os dados (banco SQLite + chave de cifragem `secret.key`) ficam no volume `office-data`, montado em `/data`.
- O `docker-compose.yml` publica a porta só em `127.0.0.1:8787`: quem acessa de fora é o proxy reverso.
- O `.env.example` da raiz desliga a equipe de demonstração (`DEMO_AGENTS=0`). Para um ambiente de
  vitrine, use `DEMO_AGENTS=1`.

## 2. Node direto

Requisito: Node.js 24 ou mais novo (o servidor roda TypeScript direto, sem etapa de compilação).

```bash
npm run setup               # instala server/ e client/
npm run build               # compila o escritório 3D em client/dist
cp server/.env.example server/.env   # defina ADMIN_PASSWORD
npm start
```

Mantenha o processo rodando com o gerenciador de processos de sua preferência. Os dados ficam em
`server/data/` (ou em `DATA_DIR`).

## 3. Proxy reverso com HTTPS

Coloque o escritório atrás de um proxy reverso (Nginx, Caddy, Traefik…) com HTTPS. O proxy precisa:

- repassar **WebSocket** no caminho `/ws` (cabeçalhos `Upgrade` e `Connection`);
- aceitar corpo de requisição de até **8 MB** (logos e fotos vão como dataURL);
- encaminhar o IP do visitante em `X-Forwarded-For`.

Exemplo mínimo com Caddy:

```
escritorio.exemplo.com {
  reverse_proxy 127.0.0.1:8787
}
```

Exemplo com Nginx:

```nginx
location / {
  proxy_pass http://127.0.0.1:8787;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  client_max_body_size 8m;
}
```

### TRUST_PROXY

Atrás de um proxy, todas as conexões chegam ao Node vindas do próprio proxy. Defina `TRUST_PROXY=1`
para o servidor confiar em **um** salto de proxy e usar o IP real do visitante (lido de
`X-Forwarded-For`). Isso importa para:

- o registro de acessos do painel **Segurança**;
- o freio de login (10 senhas erradas em 10 minutos bloqueiam a mesma origem).

Use um número maior se houver mais de um proxy na frente (por exemplo CDN + proxy). Não defina
`TRUST_PROXY` se o servidor estiver exposto direto: qualquer cliente poderia forjar o cabeçalho.

## 4. Checklist de produção

- [ ] `ADMIN_PASSWORD` forte definido (sem ele, qualquer visitante vira administrador).
- [ ] HTTPS ativo e porta 8787 **não** exposta diretamente.
- [ ] `TRUST_PROXY` configurado conforme o número de proxies.
- [ ] Backup da pasta de dados (banco **e** `secret.key`; sem a chave, as credenciais salvas não abrem).
- [ ] Chaves de provedores de IA em variáveis de ambiente, nunca em arquivos versionados.
- [ ] `GET /api/session` sem token responde `401` com `authRequired: true`.

## 5. Embutir em outro sistema

O link de visitante (Ajustes → Integração / Segurança) é somente leitura e pode ser aberto num iframe:

```html
<iframe src="https://escritorio.exemplo.com/?view=<token-de-visitante>" style="width:100%;height:80vh;border:0"></iframe>
```

Guarde o token de visitante na configuração do sistema que embute, não fixo no código.
