from dataclasses import dataclass, field
from typing import Protocol

from .config import LLMSettings

MAX_OUTPUT_BYTES = 64 * 1024
MAX_OUTPUT_TOKENS = 8192


class LLMError(Exception):
    code = "llm_error"
    message = "Text generation failed."

    def __init__(self) -> None:
        super().__init__(self.message)


class LLMConfigurationError(LLMError):
    code = "llm_configuration_error"
    message = "LLM configuration is missing or unsupported."


class LLMInvalidRequestError(LLMError):
    code = "llm_invalid_request"
    message = "Text generation request is invalid."


class LLMTimeoutError(LLMError):
    code = "llm_timeout"
    message = "Text generation timed out."


class LLMRateLimitError(LLMError):
    code = "llm_rate_limited"
    message = "Text generation is temporarily rate limited."


class LLMUnavailableError(LLMError):
    code = "llm_unavailable"
    message = "Text generation is temporarily unavailable."


class LLMProviderRejectedError(LLMError):
    code = "llm_provider_rejected"
    message = "The text-generation request was rejected."


class LLMInvalidResponseError(LLMError):
    code = "llm_invalid_response"
    message = "The text-generation provider returned an invalid response."


@dataclass(frozen=True)
class TextGenerationRequest:
    instructions: str = field(repr=False)
    input_text: str = field(repr=False)
    max_output_tokens: int = 4096

    def __post_init__(self) -> None:
        if (
            not isinstance(self.instructions, str)
            or not self.instructions.strip()
            or not isinstance(self.input_text, str)
            or not self.input_text.strip()
            or type(self.max_output_tokens) is not int
            or not 1 <= self.max_output_tokens <= MAX_OUTPUT_TOKENS
        ):
            raise LLMInvalidRequestError()


@dataclass(frozen=True)
class TextGenerationResult:
    text: str = field(repr=False)


class TextGenerator(Protocol):
    async def generate(
        self, request: TextGenerationRequest
    ) -> TextGenerationResult: ...

    async def aclose(self) -> None: ...


def create_text_generator(settings: LLMSettings) -> TextGenerator:
    provider = settings.provider.strip().lower() if settings.provider else ""
    model = settings.model.strip() if settings.model else ""
    api_key = settings.api_key.strip() if settings.api_key else ""

    if not provider or not model or not api_key or provider != "openai":
        raise LLMConfigurationError()

    from .openai_adapter import OpenAITextGenerator

    return OpenAITextGenerator(model=model, api_key=api_key)
