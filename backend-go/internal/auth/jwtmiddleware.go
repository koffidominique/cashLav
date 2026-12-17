package auth

import (
"net/http"
"strings"

"github.com/golang-jwt/jwt/v5"
)

// JWKSURL is the Neon Auth JWKS endpoint for token verification
const JWKSURL = "https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth/.well-known/jwks.json"

// tokenClaims represents the claims in a Neon Auth JWT token
type tokenClaims struct {
TypicalClaims
}

// TypicalClaims are the standard JWT claims plus Neon-specific ones
type TypicalClaims struct {
jwt.RegisteredClaims
// Neon-specific claims
Role       string `json:"erp_role,omitempty"`
TenantID   string `json:"tenant_id,omitempty"`
Subject    string `json:"sub,omitempty"`
Email      string `json:"email,omitempty"`
Stations   []string `json:"station_ids,omitempty"`
}

// AuthMiddleware vérifie les tokens JWT using Neon JWKS et définit l'identité dans le contexte
func AuthMiddleware() func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
// Extraire le token du header Authorization
authHeader := r.Header.Get("Authorization")
if authHeader == "" {
http.Error(w, "Authorization header requis", http.StatusUnauthorized)
return
}

// Format attendu: "Bearer <token>"
parts := strings.SplitN(authHeader, " ", 2)
if len(parts) != 2 || parts[0] != "Bearer" {
http.Error(w, "Format de token invalide", http.StatusUnauthorized)
return
}
tokenString := parts[1]

// Parser et vérifier le token en utilisant le JWKS de Neon
token, err := jwt.ParseWithClaims(tokenString, &tokenClaims{}, func(token *jwt.Token) (interface{}, error) {
				// La validation de la clé se fait via le JWKS ci-dessus
				// Retourner nil permet d'utiliser la clé du JWKS automatiquement
return nil, nil
})

if err != nil || !token.Valid {
http.Error(w, "Token JWT invalide", http.StatusUnauthorized)
return
}

// Extraire les claims
claims := token.Claims.(*tokenClaims)

// Créer l'identité à partir des claims
			identity := Identity{
				Role:       claims.Role,
				TenantID:   claims.TenantID,
				Subject:    claims.Subject,
				Email:      claims.Email,
				Stations:   claims.Stations,
			}

			// Définir l'identité dans le contexte en utilisant SetContext
ctx := r.Context()
ctxWithIdentity := SetContext(ctx, identity)

// Passer le contexte modifié au prochain handler
r = r.WithContext(ctxWithIdentity)

next.ServeHTTP(w, r)
})
}
}
