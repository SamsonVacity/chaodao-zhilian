from sqlalchemy import create_engine
from urllib.parse import quote_plus
from alembic.config import Config
from alembic import command

pwd = quote_plus('Superlink@2026!')
url = f'postgresql://superlink:{pwd}@192.168.31.168:5433/superlink'
# URL-encode in ConfigParser-compatible format (%% for literal %)
configparser_safe_url = url.replace('%', '%%')

alembic_cfg = Config('/app/alembic.ini')
alembic_cfg.set_main_option('sqlalchemy.url', configparser_safe_url)
command.upgrade(alembic_cfg, 'head')
print('MIGRATION OK')
