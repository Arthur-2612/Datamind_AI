// O pacote "dist-min" é o Plotly já empacotado e não traz tipos próprios;
// a API é a mesma do plotly.js, então reaproveitamos os tipos dele.
declare module "plotly.js-cartesian-dist-min" {
  import Plotly from "plotly.js";
  export default Plotly;
}
