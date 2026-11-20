# Evidence retained for the pause

Captured locally on 2026-11-15 while preparing the maintainer-requested pause.
No GitHub/origin request was made to capture or verify these files. The files
already existed in temporary directories from prior executed checks. This
snapshot makes the local restart independent of `/tmp` and remote artifact expiry.

| Archive | Contents | Original scope |
| --- | --- | --- |
| [local-browser-evidence.zip](local-browser-evidence.zip) | 14 files: drawing/metadata JSON, molecular/editor figures and two-mode/pinned interaction figures | Chrome 157.0.8103.38, 28 browser controls; 52 interaction drawings for 26 prepared fragments plus 12 molecular drawings |
| [previous-ci-native-evidence.zip](previous-ci-native-evidence.zip) | 10 files: native origin, 7 ionic/8 participant/9 diagram cases, 26 baseline DOM drawings and figures | Previously downloaded native evidence from run 43799616525 attempt 2 at `a769a74`; earlier first composition |

The [manifest](manifest.json) records every archive/member size and SHA256,
source identities, the pause instruction and checkpoint verification. Both ZIPs
are reconstructed local archives with original file bytes and normalized archive
timestamps. Their hashes are **not** the original GitHub artifact ZIP hashes.
Neither archive certifies the unpublished head's hosted CI, Qt, a scientific
benchmark or a public installed package.

The full browser run's drawing output is preserved. A later strengthened atomic
control passed separately; its targeted runner wrote no drawings and was not
allowed to overwrite this 52-drawing record. The original implementation receipt
remains [interaction_layout_20261115.json](../interaction_layout_20261115.json).

## Offline integrity and inspection

Run from the repository root. This checks all expected files, sizes, entry names
and SHA256 hashes without accessing a remote or extracting executable content:

```bash
python - <<'PY'
import hashlib
import json
import zipfile
from pathlib import Path
root = Path('devguide/evidence/pause_20261115')
manifest = json.loads((root / 'manifest.json').read_text())
for item in manifest['archives']:
    path = root / item['path']
    assert path.stat().st_size == item['bytes']
    assert hashlib.sha256(path.read_bytes()).hexdigest() == item['sha256']
    with zipfile.ZipFile(path) as archive:
        assert archive.namelist() == [entry['path'] for entry in item['entries']]
        assert archive.testzip() is None
        for entry in item['entries']:
            data = archive.read(entry['path'])
            assert len(data) == entry['bytes']
            assert hashlib.sha256(data).hexdigest() == entry['sha256']
    print(path.name, 'verified')
PY
```

After integrity verification, unpack into a task-owned temporary directory if
needed for inspection. The established Python drawing oracles can receive
`interactions/drawings.json` and `molecular/drawings.json` from the local archive;
`svg/drawings.json` from the earlier CI archive uses the explicit legacy
26-drawing profile. Scientific provider dependencies are required to execute an
oracle, but reading/hashing the evidence requires only Python's standard library.

The source inputs and retained native reference SMILES/MOL stay in the tracked
`tests/data/` corpora. Provider source, runtime, installed metadata and native
binary hashes are different observations; keep their original distinction.
