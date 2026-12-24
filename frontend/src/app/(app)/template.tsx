/**
 * Diferente do layout, o template é montado de novo a cada troca de página.
 * Por isso a animação de entrada (.page-enter, em globals.css) roda toda vez
 * que a pessoa navega, sem nenhum código de animação nas páginas.
 */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
