// Interface language is independent of the phone locale and model conversations.
let language='zh'
export function setLanguage(value){
  language=value==='en'?'en':'zh'
}
export const t=(zh,en)=>language==='en'?en:zh
export const locale=()=>t('zh-CN','en-US')
