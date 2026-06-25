SELECT 'llm_config_meta', count(*) FROM llm_config_meta
UNION ALL SELECT 'llm_profiles', count(*) FROM llm_profiles
UNION ALL SELECT 'triples', count(*) FROM triples
UNION ALL SELECT 'triple_tags', count(*) FROM triple_tags
UNION ALL SELECT 'triple_attr', count(*) FROM triple_attr
UNION ALL SELECT 'triple_provenance', count(*) FROM triple_provenance;
