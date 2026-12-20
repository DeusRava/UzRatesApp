export type Tabs = {
  Rates: {openCode?: string; openSeq?: number} | undefined;
  Banks: undefined;
  Converter: {preset?: {code: string; amount: string}} | undefined;
  Settings: undefined;
};
