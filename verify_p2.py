"""P2 语法验证"""
import sys, os

files = [
    'services/world_service.py',
    'services/blueprint_service.py',
    'services/audit_service.py',
    'services/story_pipeline_service.py',
    'routers/pipeline_router.py',
    'pipeline/recovery.py',
    'pipeline/prose_composer.py',
    'routers/world_router.py',
    'routers/blueprint_router.py',
    'routers/audit_router.py',
    'main.py',
]

ok = 0
errs = []
for f in files:
    try:
        with open(f, encoding='utf-8') as fh:
            compile(fh.read(), f, 'exec')
        ok += 1
        print(f'  OK  {f}')
    except SyntaxError as e:
        errs.append(f'{f}: {e}')
        print(f'  FAIL  {f} -> {e}')

print(f'\n{ok}/{len(files)} passed, {len(errs)} failed')
sys.exit(1 if errs else 0)
