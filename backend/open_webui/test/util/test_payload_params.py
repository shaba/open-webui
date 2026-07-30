from open_webui.utils.payload import (
    apply_model_params_to_body_ollama,
    apply_model_params_to_body_openai,
)


class TestOpenAIModelParams:
    """Model params are cast where a mapping exists and forwarded verbatim otherwise."""

    def test_mapped_params_are_cast(self):
        body = apply_model_params_to_body_openai(
            {'temperature': '0.5', 'top_p': '0.8', 'max_tokens': '2048'},
            {'model': 'm', 'messages': []},
        )

        assert body['temperature'] == 0.5
        assert body['top_p'] == 0.8
        assert body['max_tokens'] == 2048

    def test_open_webui_only_params_are_dropped(self):
        body = apply_model_params_to_body_openai(
            {'function_calling': 'native', 'stream_response': True, 'temperature': 0.2},
            {'model': 'm'},
        )

        assert 'function_calling' not in body
        assert 'stream_response' not in body
        assert body['temperature'] == 0.2

    def test_unmapped_params_pass_through_untouched(self):
        """The mappings dict is a cast table, not an allowlist.

        Server-specific inference options therefore reach the upstream endpoint as
        stored. `chat_template_kwargs` is the case we rely on: llama.cpp, vLLM and
        SGLang all read it to toggle a model's thinking mode per request, so a
        workspace model can pin thinking on or off without a code change here.
        """
        body = apply_model_params_to_body_openai(
            {'chat_template_kwargs': {'enable_thinking': False}},
            {'model': 'm', 'messages': []},
        )

        assert body['chat_template_kwargs'] == {'enable_thinking': False}

    def test_custom_params_json_strings_are_parsed(self):
        """custom_params is the UI route to the same thing, and arrives JSON-encoded."""
        body = apply_model_params_to_body_openai(
            {'custom_params': {'chat_template_kwargs': '{"enable_thinking": true}'}},
            {'model': 'm'},
        )

        assert body['chat_template_kwargs'] == {'enable_thinking': True}

    def test_custom_params_override_stored_params(self):
        body = apply_model_params_to_body_openai(
            {'temperature': 0.5, 'custom_params': {'temperature': 0.9}},
            {'model': 'm'},
        )

        assert body['temperature'] == 0.9

    def test_none_values_never_reach_the_body(self):
        body = apply_model_params_to_body_openai(
            {'temperature': None, 'chat_template_kwargs': None},
            {'model': 'm'},
        )

        assert 'temperature' not in body
        assert 'chat_template_kwargs' not in body


class TestOllamaModelParams:
    """Ollama takes inference options nested under `options`, not at the body root."""

    def test_max_tokens_is_renamed_into_options(self):
        body = apply_model_params_to_body_ollama({'max_tokens': 100}, {'model': 'm'})

        assert body['options']['num_predict'] == 100
        assert 'max_tokens' not in body
        assert 'max_tokens' not in body['options']

    def test_think_is_hoisted_to_the_body_root(self):
        """`think` is Ollama's own thinking switch, and it is a root-level field."""
        body = apply_model_params_to_body_ollama({'think': True, 'temperature': 0.5}, {'model': 'm'})

        assert body['think'] is True
        assert body['options']['temperature'] == 0.5
        assert 'think' not in body['options']

    def test_unmapped_params_pass_through_into_options(self):
        body = apply_model_params_to_body_ollama(
            {'chat_template_kwargs': {'enable_thinking': False}},
            {'model': 'm'},
        )

        assert body['options']['chat_template_kwargs'] == {'enable_thinking': False}
