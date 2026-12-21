/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
}
declare const __GAS__: boolean;
declare module '*.svg' {
  const url: string;
  export default url;
}
