/**
 * O português do Plotly.
 *
 * O pacote reduzido que usamos só traz inglês: sem isto, os eixos de data
 * mostram "Feb 2025" numa tela em português. Só entram os textos que nossos
 * gráficos mostram (datas, o balão das caixas e as dicas de clique); os da
 * barra de botões ficam de fora, porque ela está desligada.
 */
import type { Config } from "plotly.js";

import type { Locale } from "@/i18n";

// Em português, meses e dias da semana se escrevem em minúsculas.
const PT_BR: Config["locales"][string] = {
  dictionary: {
    "Double-click on legend to isolate one trace":
      "Clique duas vezes na legenda para ver só uma série",
    "Double-click to zoom back out": "Clique duas vezes para voltar ao tamanho normal",
    // No balão das caixas, o Plotly procura a palavra já com os dois-pontos.
    "lower fence:": "limite inferior:",
    "upper fence:": "limite superior:",
    "max:": "máximo:",
    "median:": "mediana:",
    "min:": "mínimo:",
  },
  format: {
    days: [
      "domingo",
      "segunda-feira",
      "terça-feira",
      "quarta-feira",
      "quinta-feira",
      "sexta-feira",
      "sábado",
    ],
    shortDays: ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"],
    months: [
      "janeiro",
      "fevereiro",
      "março",
      "abril",
      "maio",
      "junho",
      "julho",
      "agosto",
      "setembro",
      "outubro",
      "novembro",
      "dezembro",
    ],
    shortMonths: [
      "jan",
      "fev",
      "mar",
      "abr",
      "mai",
      "jun",
      "jul",
      "ago",
      "set",
      "out",
      "nov",
      "dez",
    ],
    date: "%d/%m/%Y",
    // O dia vem antes do mês: "5 fev 2025", e não "fev 5, 2025".
    dayMonth: "%-d %b",
    dayMonthYear: "%-d %b %Y",
  },
};

/** A parte da configuração do Plotly que depende do idioma da tela. */
export function plotlyLocale(locale: Locale): Partial<Config> {
  return locale === "pt" ? { locale: "pt-BR", locales: { "pt-BR": PT_BR } } : {};
}
