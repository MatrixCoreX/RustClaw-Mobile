"""Prepare only pinned model and inference dependencies. Never download code at runtime."""
import hashlib
import json
import os
import shutil
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from zipfile import ZipFile

root = Path('out')
assets = root/'assets'
cache = Path(os.getenv('MOBILE_DEPENDENCY_CACHE', 'out/model-cache'))
for folder in [cache, assets, root/'ai']:
    folder.mkdir(exist_ok=True, parents=True)

def prepare(item):
    name, (digest, url) = item
    file = cache/name
    if not file.exists():
        tmp = file.with_suffix('.partial')
        subprocess.run(['curl', '-fsSL', '--retry', '3', '--max-time', '180', url, '-o', tmp], check=True)
        if hashlib.sha256(tmp.read_bytes()).hexdigest()!=digest:
            raise ValueError(name)
        tmp.replace(file)
    if hashlib.sha256(file.read_bytes()).hexdigest()!=digest:
        raise ValueError(name)
    if file.suffix == '.aar':
        with ZipFile(file) as z:
            (root/'ai'/f'{file.stem}.jar').write_bytes(z.read('classes.jar'))
            for entry in z.namelist():
                fields=entry.split('/')
                if len(fields)==3 and fields[0]=='jni' and fields[1] in ('arm64-v8a','armeabi-v7a','x86_64','x86') and fields[2].endswith('.so'):
                    dest=root/'lib'/fields[1]/fields[2]
                    dest.parent.mkdir(exist_ok=True, parents=True)
                    dest.write_bytes(z.read(entry))
            if 'LICENSE' in z.namelist():
                (assets/f'{file.stem}-license.txt').write_bytes(z.read('LICENSE'))
    elif name=='mobile.zip':
        with ZipFile(file) as z:
            (assets/'image.tflite').write_bytes(z.read('mobilenet_v1_1.0_224_quant.tflite'))
            (assets/'labels.txt').write_bytes(z.read('labels_mobilenet_quant_v1_224.txt'))
    else:
        shutil.copyfile(file,assets/name)

with ThreadPoolExecutor(3) as pool:
    list(pool.map(prepare,json.loads(Path('ci/models.json').read_text()).items()))
shutil.copyfile('THIRD_PARTY.md',assets/'inference-notices.txt')
