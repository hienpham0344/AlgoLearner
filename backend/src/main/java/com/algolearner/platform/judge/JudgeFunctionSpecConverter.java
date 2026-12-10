package com.algolearner.platform.judge;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

@Converter
public class JudgeFunctionSpecConverter implements AttributeConverter<JudgeFunctionSpec, String> {
    @Override public String convertToDatabaseColumn(JudgeFunctionSpec value) { return value==null ? null : value.json(); }
    @Override public JudgeFunctionSpec convertToEntityAttribute(String value) { return JudgeFunctionSpec.parse(value); }
}
