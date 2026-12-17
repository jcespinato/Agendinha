# Cabeçalhos de segurança

## Já aplicados (`next.config.ts`)

Não mudam nada no visual nem no funcionamento:

| Cabeçalho | Valor | Para quê |
|-----------|-------|----------|
| `X-Content-Type-Options` | `nosniff` | O navegador não "adivinha" o tipo de arquivo |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Links externos (WhatsApp, ANPD) não recebem o caminho completo da página |
| `X-Frame-Options` | `SAMEORIGIN` | Impede que outro site mostre o painel dentro de um iframe (clickjacking) |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | Bloqueia recursos do navegador que o site não usa |
| (removido) `X-Powered-By` | — | Não anuncia o framework |

## Sugeridos (ainda NÃO aplicados)

Teste no domínio final antes de ligar.

### HSTS (no Caddy, só com HTTPS funcionando)

```
exemplo.com.br, www.exemplo.com.br {
  encode zstd gzip
  header Strict-Transport-Security "max-age=31536000; includeSubDomains"
  reverse_proxy 127.0.0.1:3000
}
```

Comece com `max-age=300` por um dia; se nada quebrar, suba para um ano. Só acrescente `preload` quando tiver certeza de que todos os subdomínios têm HTTPS.

### Content-Security-Policy

Ligue primeiro em modo de relatório (`Content-Security-Policy-Report-Only`), navegue por todas as telas e veja o console do navegador:

```
default-src 'self';
script-src 'self' 'unsafe-inline';
style-src 'self' 'unsafe-inline';
img-src 'self' data: https:;
font-src 'self';
connect-src 'self';
frame-ancestors 'self';
form-action 'self';
base-uri 'self';
object-src 'none'
```

Por que `'unsafe-inline'` em scripts: o Next injeta scripts inline de hidratação e a página pública tem o JSON-LD. Para tirar, é preciso CSP com *nonce* gerado no `proxy.ts` (ver `node_modules/next/dist/docs/app/guides/content-security-policy.md`), o que deixa todas as páginas dinâmicas. `img-src https:` cobre logos e fotos externas dos negócios; restrinja ao domínio do armazenamento de imagens quando o upload existir.

Ao incluir WhatsApp gateway, analytics ou gateway de pagamento, acrescente os domínios deles em `connect-src`/`script-src`.
