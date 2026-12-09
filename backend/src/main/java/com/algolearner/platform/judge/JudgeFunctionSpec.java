package com.algolearner.platform.judge;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Set;

/** Bounded Function/Method wire contract. Null means standard IO; legacy function problems use DEFAULT. */
public record JudgeFunctionSpec(String name, List<ValueType> parameterTypes, ValueType returnType) {
    public enum ValueType { INT, LONG, DOUBLE, BOOLEAN, STRING, INT_ARRAY, LONG_ARRAY, DOUBLE_ARRAY, BOOLEAN_ARRAY, STRING_ARRAY }
    private static final ObjectMapper JSON = new ObjectMapper().enable(com.fasterxml.jackson.core.JsonParser.Feature.STRICT_DUPLICATE_DETECTION).enable(com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
    private static final Set<String> RESERVED = Set.of("class", "return", "if", "else", "while", "for", "def", "lambda", "import", "new", "public", "private", "static", "void", "try", "catch", "finally", "throw", "true", "false", "null", "None", "True", "False", "pass", "async", "await", "yield", "package", "this", "super", "switch", "case", "default", "break", "continue", "assert", "del", "elif", "except", "exec", "from", "global", "in", "is", "nonlocal", "not", "or", "and", "raise", "with", "as", "match", "type", "print", "__import__", "record", "var", "sealed", "permits");
    public static final JudgeFunctionSpec DEFAULT = new JudgeFunctionSpec("solve", List.of(ValueType.INT_ARRAY), ValueType.INT);
    public JudgeFunctionSpec {
        if (name == null || !name.matches("[A-Za-z][A-Za-z0-9_]{0,63}") || RESERVED.contains(name) || javax.lang.model.SourceVersion.isKeyword(name)
                || parameterTypes == null || parameterTypes.size() > 16 || parameterTypes.stream().anyMatch(java.util.Objects::isNull)
                || returnType == null) throw new IllegalArgumentException("Invalid function signature");
        parameterTypes = List.copyOf(parameterTypes);
    }
    public static JudgeFunctionSpec parse(String json) {
        if (json == null) return null;
        try { return JSON.readValue(json, JudgeFunctionSpec.class); }
        catch (Exception error) { throw new IllegalArgumentException("Invalid function signature", error); }
    }
    public String json() {
        try { return JSON.writeValueAsString(this); }
        catch (Exception error) { throw new IllegalStateException("Cannot encode function signature", error); }
    }
    public void validateTestCase(String input, String expected) { validateInput(input); if(expected!=null)validateExpected(expected); }
    public void validateInput(String input) {
        try {
            JsonNode root = JSON.readTree(input);
            if (root == null || !root.isObject() || root.size() != 1 || !root.has("args") || !root.get("args").isArray()
                    || root.get("args").size() != parameterTypes.size()) throw new IllegalArgumentException("Function input requires {args:[...]} matching the signature");
            for (int i=0;i<parameterTypes.size();i++) validateValue(root.get("args").get(i), parameterTypes.get(i));
        } catch (java.io.IOException error) { throw new IllegalArgumentException("Invalid function input JSON", error); }
    }
    public void validateExpected(String expected) {
        try { validateValue(JSON.readTree(expected), returnType); }
        catch (java.io.IOException error) { throw new IllegalArgumentException("Invalid function output JSON", error); }
    }
    public boolean matches(String expected, String actual) {
        try {
            JsonNode e=JSON.readTree(expected), a=JSON.readTree(actual);
            validateValue(e, returnType); validateValue(a, returnType);
            return equalValue(e,a,returnType);
        } catch (Exception error) { return false; }
    }
    private static boolean equalValue(JsonNode e, JsonNode a, ValueType type) {
        if (type.name().endsWith("_ARRAY")) {
            if(e.size()!=a.size()) return false;
            var scalar=ValueType.valueOf(type.name().replace("_ARRAY",""));
            for(int i=0;i<e.size();i++) if(!equalValue(e.get(i),a.get(i),scalar)) return false;
            return true;
        }
        return type==ValueType.DOUBLE ? Double.compare(e.doubleValue(),a.doubleValue())==0 : e.equals(a)
                || (e.isIntegralNumber() && a.isIntegralNumber() && e.bigIntegerValue().equals(a.bigIntegerValue()));
    }
    private static void validateValue(JsonNode node, ValueType type) {
        if(node==null || node.isNull()) throw new IllegalArgumentException("Null function values are unsupported");
        if(type.name().endsWith("_ARRAY")) {
            if(!node.isArray() || node.size()>10000) throw new IllegalArgumentException("Expected bounded one-dimensional array");
            var scalar=ValueType.valueOf(type.name().replace("_ARRAY",""));
            for(var value:node) validateValue(value,scalar);
            return;
        }
        boolean valid=switch(type) {
            case INT -> node.isIntegralNumber() && node.canConvertToInt();
            case LONG -> node.isIntegralNumber() && node.canConvertToLong();
            case DOUBLE -> node.isNumber() && Double.isFinite(node.doubleValue());
            case BOOLEAN -> node.isBoolean();
            case STRING -> node.isTextual();
            default -> false;
        };
        if(!valid) throw new IllegalArgumentException("Function value does not match " + type);
    }
}
