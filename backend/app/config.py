import os
import tempfile
from dataclasses import dataclass, field
from pathlib import Path


class ConfigurationError(ValueError):
    pass


@dataclass(frozen=True)
class LLMSettings:
    provider: str | None = None
    model: str | None = None
    api_key: str | None = field(default=None, repr=False, compare=False)


@dataclass(frozen=True)
class Settings:
    temp_dir: Path
    llm: LLMSettings = field(default_factory=LLMSettings)


def validate_temp_dir(value: str) -> Path:
    try:
        path = Path(value).expanduser()
        if not value.strip() or not path.is_absolute():
            raise ConfigurationError("Temporary directory must be an absolute path.")
        path = path.resolve()
        public_root = Path(__file__).resolve().parents[2]
        if path == public_root or public_root in path.parents:
            raise ConfigurationError("Temporary directory must be outside the frontend tree.")
        if path.exists() and not path.is_dir():
            raise ConfigurationError("Temporary directory must be a directory.")
    except (OSError, RuntimeError, ValueError) as error:
        if isinstance(error, ConfigurationError):
            raise
        raise ConfigurationError("Temporary directory configuration is invalid.") from None
    return path


def load_settings() -> Settings:
    value = os.environ.get(
        "CAREERPILOT_TEMP_DIR",
        str(Path(tempfile.gettempdir()) / "careerpilot"),
    )
    llm = LLMSettings(
        provider=os.environ.get("CAREERPILOT_LLM_PROVIDER"),
        model=os.environ.get("CAREERPILOT_LLM_MODEL"),
        api_key=os.environ.get("OPENAI_API_KEY"),
    )
    return Settings(temp_dir=validate_temp_dir(value), llm=llm)
