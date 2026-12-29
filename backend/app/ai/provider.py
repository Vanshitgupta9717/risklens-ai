from app.ai.config import AISettings


def get_chat_model(config: AISettings):
    """Return an actual provider adapter, or None. Never substitute canned generation."""
    if config.llm_provider == "none":
        return None
    if config.llm_provider == "openai":
        from langchain_openai import ChatOpenAI

        if not config.openai_api_key:
            raise ValueError("OpenAI generation requires a server-side OPENAI_API_KEY")
        return ChatOpenAI(
            model=config.llm_model,
            api_key=config.openai_api_key,
            base_url=config.openai_base_url,
            timeout=config.ai_timeout_seconds,
            max_retries=0,
            max_tokens=1600,
        )
    from langchain_ollama import ChatOllama

    return ChatOllama(
        model=config.llm_model,
        base_url=config.ollama_base_url,
        temperature=0,
        num_predict=1600,
        client_kwargs={"timeout": config.ai_timeout_seconds},
    )
