from open_webui.routers.models import MODEL_ID_MAX_LENGTH, is_valid_model_id


class TestIsValidModelId:
    """Model ids double as public API handles, so degenerate ids must be rejected."""

    def test_plain_ids_are_accepted(self):
        assert is_valid_model_id('my-assistant')
        assert is_valid_model_id('gpt-4o')
        assert is_valid_model_id('1')

    def test_non_latin_ids_are_accepted(self):
        # Ids travel as query parameters and JSON bodies, never as URL path
        # segments, so a hand-typed non-latin id is usable.
        assert is_valid_model_id('личный-агент')
        assert is_valid_model_id('智能助手')

    def test_empty_id_is_rejected(self):
        assert not is_valid_model_id('')
        assert not is_valid_model_id(None)

    def test_separator_only_id_is_rejected(self):
        # What the old frontend slug produced for any non-latin name.
        assert not is_valid_model_id('-')
        assert not is_valid_model_id('--')
        assert not is_valid_model_id('___')
        assert not is_valid_model_id('   ')
        assert not is_valid_model_id('...')

    def test_length_limit_is_enforced(self):
        assert is_valid_model_id('a' * MODEL_ID_MAX_LENGTH)
        assert not is_valid_model_id('a' * (MODEL_ID_MAX_LENGTH + 1))
