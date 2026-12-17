import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";
import { t } from "@/i18n";
import { SESSION_COOKIE } from "@/server/auth/session";

// Dinâmica para o canonical usar o APP_URL de produção (lido na requisição, não no build).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: t("legal.cookiesTitle"),
  description: t("legal.cookiesDescription"),
  alternates: { canonical: "/cookies" },
};

/**
 * Política de Cookies. Hoje só existe o cookie de sessão (necessário), por isso o site não
 * mostra banner de consentimento. Ao incluir analytics ou pixel, crie o banner ANTES
 * (ver docs/LGPD.md) e atualize a tabela abaixo.
 */
export default function CookiesPage() {
  return (
    <LegalPage title={t("legal.cookiesTitle")}>
      <h2>1. O que são cookies</h2>
      <p>
        Cookies são pequenos arquivos que o site guarda no seu navegador. Alguns são necessários para o site funcionar; outros
        servem para estatística ou publicidade e só podem ser usados com o seu consentimento.
      </p>

      <h2>2. Cookies que usamos</h2>
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th>Categoria</th>
              <th>Cookie</th>
              <th>Para quê</th>
              <th>Duração</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Necessários</td>
              <td>
                <code>{SESSION_COOKIE}</code>
              </td>
              <td>
                Manter o empreendedor conectado ao painel. Só é criado ao fazer login. É protegido contra leitura por scripts
                (HttpOnly) e não é enviado a outros sites (SameSite).
              </td>
              <td>Até 30 dias, ou até sair da conta</td>
            </tr>
            <tr>
              <td>Estatísticos</td>
              <td colSpan={3}>Nenhum. Não usamos Google Analytics nem ferramentas parecidas.</td>
            </tr>
            <tr>
              <td>Marketing</td>
              <td colSpan={3}>Nenhum. Não usamos Meta Pixel, Google Ads nem ferramentas parecidas.</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Também não guardamos dados no armazenamento local do navegador (localStorage) e não carregamos scripts ou fontes de
        terceiros. Quem só visita a página de um negócio para ver os serviços não recebe nenhum cookie.
      </p>

      <h2>3. Por que não mostramos um aviso de cookies</h2>
      <p>
        O único cookie é estritamente necessário para o login funcionar, e por isso não depende de consentimento. Se um dia
        passarmos a usar cookies de estatística ou de marketing, eles só serão ativados depois que você aceitar, em um aviso
        com as opções de aceitar, recusar ou escolher, e você poderá mudar a escolha a qualquer momento.
      </p>

      <h2>4. Como controlar</h2>
      <p>
        Você pode apagar ou bloquear cookies nas configurações do seu navegador. Se bloquear o cookie de sessão, não será possível
        entrar no painel.
      </p>

      <h2>5. Mais informações</h2>
      <p>
        Veja a <Link href="/privacidade">Política de Privacidade</Link> para saber como tratamos dados pessoais e como exercer seus
        direitos.
      </p>
    </LegalPage>
  );
}
