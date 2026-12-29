package dev.mars.annper.acceptance;

import static java.nio.charset.StandardCharsets.UTF_8;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import tools.jackson.databind.json.JsonMapper;

/** Loopback OIDC discovery, public key and one-use authorization code exchange for the packaged host. */
final class IdentityProvider implements AutoCloseable {
    private static final JsonMapper JSON = new JsonMapper();
    private final HttpServer server;
    private final KeyPair key;
    final String issuer;
    final String secret = UUID.randomUUID().toString();
    private volatile Map<String, String> authorization;
    private String code;
    private String subject;

    IdentityProvider() throws Exception {
        var generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        key = generator.generateKeyPair();
        var publicKey = (RSAPublicKey) key.getPublic();
        var modulus = publicKey.getModulus().toByteArray();
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        issuer = "http://127.0.0.1:" + server.getAddress().getPort();
        server.createContext("/.well-known/openid-configuration", exchange -> send(exchange, Map.of(
                "issuer", issuer, "authorization_endpoint", issuer + "/authorize", "token_endpoint", issuer + "/token",
                "jwks_uri", issuer + "/keys", "id_token_signing_alg_values_supported", new String[] {"RS256"})));
        server.createContext("/keys", exchange -> send(exchange, Map.of("keys", new Object[] {
                Map.of("kty", "RSA", "alg", "RS256", "kid", "test", "use", "sig",
                        "n", encode(Arrays.copyOfRange(modulus, 1, modulus.length)),
                        "e", encode(publicKey.getPublicExponent().toByteArray()))})));
        server.createContext("/token", this::exchange);
        server.start();
    }

    synchronized String approve(Map<String, String> request) {
        return approve(request, "east");
    }

    synchronized String approve(Map<String, String> request, String subject) {
        this.subject = subject;
        authorization = request;
        code = UUID.randomUUID().toString();
        return code;
    }

    private synchronized void exchange(HttpExchange exchange) throws IOException {
        try (exchange) {
            var form = parameters(new String(exchange.getRequestBody().readAllBytes(), UTF_8));
            var basic = Base64.getEncoder().encodeToString(("annper:" + secret).getBytes(UTF_8));
            if (code == null || !code.equals(form.get("code")) || !"authorization_code".equals(form.get("grant_type"))
                    || !("Basic " + basic).equals(exchange.getRequestHeaders().getFirst("Authorization"))
                    || !authorization.get("redirect_uri").equals(form.get("redirect_uri"))
                    || !authorization.get("code_challenge").equals(encode(MessageDigest.getInstance("SHA-256")
                            .digest(form.getOrDefault("code_verifier", "").getBytes(UTF_8))))) {
                exchange.sendResponseHeaders(400, -1);
                return;
            }
            code = null;
            long now = Instant.now().getEpochSecond();
            String jwt = encode(JSON.writeValueAsBytes(Map.of("alg", "RS256", "kid", "test", "typ", "JWT"))) + "."
                    + encode(JSON.writeValueAsBytes(Map.of("iss", issuer, "sub", subject, "aud", "annper",
                            "iat", now, "exp", now + 300, "nonce", authorization.get("nonce"))));
            var signature = Signature.getInstance("SHA256withRSA");
            signature.initSign(key.getPrivate());
            signature.update(jwt.getBytes(UTF_8));
            send(exchange, Map.of("id_token", jwt + "." + encode(signature.sign()),
                    "access_token", "private-provider-token", "token_type", "Bearer", "expires_in", 300));
        } catch (GeneralSecurityException failure) {
            throw new IOException(failure);
        }
    }

    static Map<String, String> parameters(String query) {
        var fields = new HashMap<String, String>();
        for (String pair : query.split("&")) {
            var values = pair.split("=", 2);
            fields.put(values[0], URLDecoder.decode(values[1], UTF_8));
        }
        return fields;
    }

    private static String encode(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static void send(HttpExchange exchange, Object payload) throws IOException {
        try (exchange) {
            var bytes = JSON.writeValueAsBytes(payload);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
        }
    }

    @Override
    public void close() {
        server.stop(0);
    }
}
