from unittest.mock import MagicMock

import pytest

from open_webui.config import PGVECTOR_TEXT_SEARCH_CONFIG
from open_webui.retrieval.vector.dbs import pgvector
from open_webui.retrieval.vector.dbs.pgvector import PgvectorClient


def _client_with_session(session):
    client = object.__new__(PgvectorClient)
    client.session = session
    return client


def _executed_sql(session):
    return [str(call.args[0]) for call in session.execute.call_args_list]


class TestTextSearchConfigDefault:
    """The configuration name is settable but keeps the historical default."""

    def test_default_is_simple(self):
        assert PGVECTOR_TEXT_SEARCH_CONFIG == 'simple'
        assert pgvector.TEXT_SEARCH_CONFIG == 'simple'
        assert pgvector.TEXT_SEARCH_CONFIG_SQL == "'simple'::regconfig"


class TestTextSearchIndex:
    """The index DDL follows the configured text search configuration."""

    def test_index_is_created_with_configured_regconfig(self, monkeypatch):
        monkeypatch.setattr(pgvector, 'TEXT_SEARCH_CONFIG', 'ru_en')
        monkeypatch.setattr(pgvector, 'TEXT_SEARCH_CONFIG_SQL', "'ru_en'::regconfig")

        session = MagicMock()
        session.execute.return_value.scalar.return_value = None

        _client_with_session(session)._ensure_text_search_index()

        create = [sql for sql in _executed_sql(session) if 'CREATE INDEX' in sql]
        assert len(create) == 1
        assert "to_tsvector('ru_en'::regconfig, coalesce(text, ''))" in create[0]

    def test_stale_index_is_reported_instead_of_silently_kept(self, monkeypatch, caplog):
        monkeypatch.setattr(pgvector, 'TEXT_SEARCH_CONFIG', 'ru_en')
        monkeypatch.setattr(pgvector, 'TEXT_SEARCH_CONFIG_SQL', "'ru_en'::regconfig")

        session = MagicMock()
        session.execute.return_value.scalar.return_value = (
            'CREATE INDEX idx_document_chunk_text_search ON public.document_chunk '
            "USING gin (to_tsvector('simple'::regconfig, COALESCE(text, ''::text)))"
        )

        with caplog.at_level('WARNING'):
            _client_with_session(session)._ensure_text_search_index()

        assert not [sql for sql in _executed_sql(session) if 'CREATE INDEX' in sql]
        assert 'rebuilt manually' in caplog.text

    def test_matching_index_is_left_alone_but_still_idempotent(self, monkeypatch):
        monkeypatch.setattr(pgvector, 'TEXT_SEARCH_CONFIG', 'ru_en')
        monkeypatch.setattr(pgvector, 'TEXT_SEARCH_CONFIG_SQL', "'ru_en'::regconfig")

        session = MagicMock()
        session.execute.return_value.scalar.return_value = (
            'CREATE INDEX idx_document_chunk_text_search ON public.document_chunk '
            "USING gin (to_tsvector('ru_en'::regconfig, COALESCE(text, ''::text)))"
        )

        _client_with_session(session)._ensure_text_search_index()

        create = [sql for sql in _executed_sql(session) if 'CREATE INDEX' in sql]
        assert len(create) == 1
        assert 'IF NOT EXISTS' in create[0]


class TestHybridSearchQuery:
    """The lexical arm of hybrid search uses the same configuration as the index."""

    @pytest.mark.parametrize('config_name', ['simple', 'ru_en'])
    def test_query_uses_configured_regconfig(self, monkeypatch, config_name):
        monkeypatch.setattr(pgvector, 'TEXT_SEARCH_CONFIG', config_name)
        monkeypatch.setattr(pgvector, 'TEXT_SEARCH_CONFIG_SQL', f"'{config_name}'::regconfig")

        session = MagicMock()
        session.execute.return_value.mappings.return_value.all.return_value = []

        client = _client_with_session(session)
        client.hybrid_search(collection_name='c', query='миграции пакета', vectors=[], limit=3)

        fts_sql = [sql for sql in _executed_sql(session) if 'plainto_tsquery' in sql]
        assert len(fts_sql) == 1
        assert f"plainto_tsquery('{config_name}'::regconfig, :query)" in fts_sql[0]
        assert f"to_tsvector('{config_name}'::regconfig, coalesce(document_chunk.text, ''))" in fts_sql[0]
