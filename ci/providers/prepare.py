"""Run after ci/android.sh on the protected build runner. No key material in the source tree."""
import hashlib, json, os, pathlib, re, shutil, xml.etree.ElementTree as ET

root=pathlib.Path(__file__).resolve().parents[2]
out=root/'out'/'providers'
out.mkdir(exist_ok=False)
(out/'assets').mkdir()
ids={}
for field,key in [('miAppId','XSOF_APP_ID'),('miClientKey','XSOF_CLIENT_KEY'),('hmsAppId','HMS_APP_ID')]:
    if os.environ.get(key):
        value=os.environ[key]
        if not re.fullmatch(r'[A-Za-z0-9_+./=-]{1,256}',value): raise ValueError(key)
        ids[field]=value
if not ids or ('miAppId' in ids)!=('miClientKey' in ids):
    raise ValueError('At least one complete approved SDK configuration is required')
if 'miAppId' in ids:
    file=pathlib.Path(os.environ['XSOF_AAR'])
    if hashlib.sha256(file.read_bytes()).hexdigest()!=os.environ['XSOF_AAR_SHA256']:
        raise ValueError('Incorrect SDK checksum')
    shutil.copyfile(file,out/'xsof.aar')
android='{http://schemas.android.com/apk/res/android}'
ET.register_namespace('android',android[1:-1])
manifest=ET.parse(root/'AndroidManifest.xml')
app_id=manifest.getroot().attrib.pop('package')
app=manifest.find('application')
app.find('provider').set(android+'authorities',app_id+'.updates')
if 'hmsAppId' in ids:
    ET.SubElement(app,'meta-data',{android+'name':'com.huawei.hms.client.appid',android+'value':'appid='+ids['hmsAppId']})
manifest.write(out/'AndroidManifest.xml',encoding='utf-8',xml_declaration=True)
(out/'assets'/'providers.json').write_text(json.dumps(ids))
