// Android resolves the phone's primary language or a manual override before rendering.
let language='zh'
export function setLanguage(value){
  language=value==='zh'?'zh':'en'
}
export const t=(zh,en)=>language==='en'?en:zh
export const locale=()=>t('zh-CN','en-US')
