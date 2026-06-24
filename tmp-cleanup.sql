-- 只删上次 PlotPilot 失败留下的半建表，不影响主 app
DROP TABLE IF EXISTS embedding_config CASCADE;
DROP TABLE IF EXISTS llm_config_meta CASCADE;
DROP TABLE IF EXISTS llm_profiles CASCADE;
DROP TABLE IF EXISTS triples CASCADE;
DROP TABLE IF EXISTS triple_tags CASCADE;
DROP TABLE IF EXISTS triple_attr CASCADE;
DROP TABLE IF EXISTS triple_provenance CASCADE;
