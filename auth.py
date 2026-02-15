# Simple demo auth (NOT secure, good for university project demo)

USERS = {
    "admin": {"password": "12345", "role": "admin"},
    "citizen": {"password": "12345", "role": "citizen"},
}

TOKENS = {}  # token -> {username, role}

def login(username: str, password: str):
    u = USERS.get(username)
    if not u or u["password"] != password:
        return None
    # very simple token
    token = f"{username}-token"
    TOKENS[token] = {"username": username, "role": u["role"]}
    return {"token": token, "role": u["role"], "username": username}

def get_user(token: str):
    return TOKENS.get(token)
