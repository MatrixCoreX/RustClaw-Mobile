import {t} from './i18n.mjs'

// Only used to select local help text. Different versions can move these settings.
const about=['关于手机 → 版本号','About phone → Build number']
const software=['关于手机 → 软件信息 → 版本号','About phone → Software information → Build number']
const system=['系统（部分版本还需进入「高级」）','System (then Advanced on some versions)']
const more=['更多设置','Additional settings']
const other=['系统与更新、其他设置或系统设置','System & updates, Additional settings or System settings']
const version=['关于本机 → 版本信息 → 版本号','About device → Version → Version number or Build number']
const search=['设置中搜索「开发者选项」或「开发人员选项」','Settings, search for Developer options']
const guides=[
  ['xiaomi redmi poco',['小米手机 / Redmi / POCO','Xiaomi / Redmi / POCO'],
    ['我的设备或关于手机 → 全部参数与信息 → 系统版本号（OS 版本或 MIUI 版本）','About phone → Detailed info and specs → OS version or MIUI version'],more,
    ['部分机型可直接在「关于手机」里点按系统版本。','Some models show OS version directly under About phone.']],
  ['huawei',['华为','Huawei'],['关于手机 → 版本号（EMUI）或 HarmonyOS 版本号（2–4）','About phone → Build number (EMUI) or HarmonyOS version (2–4)'],
    ['系统和更新或系统','System & updates or System'],['请使用机主账户。其他系统版本请查阅对应机型手册。','Use the owner profile. For other OS versions, check the device manual.']],
  ['honor',['荣耀','Honor'],['关于手机 → 版本号','About phone → Build number'],search,
    ['也可直接在设置中搜索「版本号」。','You can also search Settings for Build number.']],
  ['oppo',['OPPO','OPPO'],version,other,
    ['部分版本显示为「关于手机 → 版本」。','Earlier releases may use About phone → Version.']],
  ['oneplus',['一加','OnePlus'],version,other,
    ['旧版可在「关于手机」直接点按版本号。','Older versions may show Build number directly under About phone.']],
  ['realme',['真我 realme','realme'],version,other],
  ['vivo iqoo',['vivo / iQOO','vivo / iQOO'],
    ['顶部搜索「软件版本号」并打开搜索结果 → 软件版本号','Search for Software version → Open the matching item → Software version'],
    ['系统管理或系统管理与升级','System management or System management & upgrade']],
  ['samsung',['三星 Galaxy','Samsung Galaxy'],
    ['关于手机 → 软件信息 → 编译编号（或版本号）',software[1]],['设置首页底部','the bottom of the main Settings page']],
  ['google',['Google Pixel','Google Pixel'],about,system],
  ['motorola',['摩托罗拉','Motorola'],about,system],
  ['zte',['中兴','ZTE'],about,system],
  ['nubia redmagic',['努比亚 / 红魔','nubia / REDMAGIC'],about,search,
    ['部分机型的「关于手机」在「系统」中。','Some models put About phone under System.']],
  ['meizu',['魅族 Flyme','Meizu Flyme'],['我的手机或关于手机 → 版本号','My phone or About phone → Build number'],
    ['辅助功能或设置搜索','Accessibility or Settings search']],
  ['asus',['华硕 / ROG','ASUS / ROG'],software,system],
  ['nothing cmf',['Nothing / CMF','Nothing / CMF'],
    ['关于手机 → 软件信息或 Android 版本 → 版本号','About phone → Software info or Android version → Build number'],system],
  ['lenovo',['联想手机 / 平板','Lenovo phone / tablet'],
    ['关于手机或关于平板电脑 → 版本号','About phone or About tablet → Build number'],search],
  ['sony',['索尼 Xperia','Sony Xperia'],about,system],
  ['lge lg',['LG','LG'],software,search],
  ['htc',['HTC','HTC'],['关于 → 软件信息 → 更多 → 版本号','About → Software information → More → Build number'],search],
  ['other',['其他安卓手机','Other Android phones'],about,system]
]

export function setupWakeGuide($){
  const picker=$('wakeBrand')
  let initialized=false
  function render(){
    const [,label,path,location,note]=guides[picker.selectedIndex]
    const parts=t(...path).split(' → ')
    const target=parts.pop()
    $('wakeVersion').textContent=t('以'+label[0]+'为例，进入「设置 → '+parts.join(' → ')+'」，连续点按「'+target+'」7 次。',
      'On '+label[1]+', open Settings → '+parts.join(' → ')+'. Tap '+target+' 7 times.')
    $('wakeExtra').textContent=note?t(...note):''
    $('wakeOptions').textContent=location===search?t('回到设置，搜索「开发者选项」或「开发人员选项」。','Search Settings for Developer options.'):
      t('回到设置，在「','Back in Settings, look in ')+t(...location)+t('」中找到开发者选项。',' for Developer options.')
  }
  picker.onchange=render
  return (brand,manufacturer)=>{
    const find=value=>guides.findIndex(([brands])=>brands.split(' ').includes((value||'').trim().toLowerCase()))
    const selected=initialized?picker.selectedIndex:[find(brand),find(manufacturer),guides.length-1].find(i=>i>=0)
    picker.replaceChildren(...guides.map(([brands,label])=>new Option(t(...label),brands.split(' ')[0])))
    picker.selectedIndex=selected
    initialized=true
    render()
  }
}
