package com.algolearner.platform.judge;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Collectors;

/** Generates trusted adapters; the generated adapter and all supplied source execute only inside the sandbox. */
final class FunctionHarness {
    private FunctionHarness() { }
    static void writeJava(Path directory, String source, JudgeFunctionSpec spec) throws IOException {
        Files.writeString(directory.resolve("Solution.java"),source,StandardCharsets.UTF_8);
        Files.writeString(directory.resolve("Main.java"),javaSource(spec),StandardCharsets.UTF_8);
    }
    static void writePython(Path directory, String source, JudgeFunctionSpec spec, String pathPrefix) throws IOException {
        Files.writeString(directory.resolve("solution.py"),source,StandardCharsets.UTF_8);
        Files.writeString(directory.resolve("main.py"),pythonSource(spec,pathPrefix),StandardCharsets.UTF_8);
    }
    static String javaSource(JudgeFunctionSpec spec) {
        String args=java.util.stream.IntStream.range(0,spec.parameterTypes().size())
                .mapToObj(i->"("+javaType(spec.parameterTypes().get(i))+")Codec.value(args.get("+i+"),\""+spec.parameterTypes().get(i).name()+"\")")
                .collect(Collectors.joining(","));
        return "import java.util.*; import java.math.*; import java.io.*; import java.nio.charset.StandardCharsets;\n"
                +"public class Main { public static void main(String[] ignored) throws Exception {\n"
                +"Object root=new Codec(new String(System.in.readAllBytes(),StandardCharsets.UTF_8)).parse();\n"
                +"if(!(root instanceof Map))throw new IllegalArgumentException(\"Expected args object\");\n"
                +"Map<?,?> object=(Map<?,?>)root; if(object.size()!=1 || !(object.get(\"args\") instanceof List))throw new IllegalArgumentException(\"Expected args array\");\n"
                +"List<?> args=(List<?>)object.get(\"args\"); if(args.size()!="+spec.parameterTypes().size()+")throw new IllegalArgumentException(\"Argument count\");\n"
                +javaType(spec.returnType())+" result=new Solution()."+spec.name()+"("+args+");\n"
                +"System.out.print(Codec.encode(result)); }}\n"+JAVA_CODEC;
    }
    private static String javaType(JudgeFunctionSpec.ValueType type) {
        String base=switch(type.name().replace("_ARRAY","")) {
            case "INT"->"int";case "LONG"->"long";case "DOUBLE"->"double";case "BOOLEAN"->"boolean";case "STRING"->"String";default->throw new IllegalArgumentException();
        };
        return base+(type.name().endsWith("_ARRAY")?"[]":"");
    }
    static String pythonSource(JudgeFunctionSpec spec,String prefix) {
        return "import json,sys,runpy,math\n"
                +"def check(value,kind):\n"
                +"    if kind.endswith('_ARRAY'):\n"
                +"        if not isinstance(value,list) or len(value)>10000: raise ValueError('Expected array')\n"
                +"        return [check(item,kind[:-6]) for item in value]\n"
                +"    if kind in ('INT','LONG'):\n"
                +"        bound=32 if kind=='INT' else 64\n"
                +"        if type(value) is not int or not -(2**(bound-1))<=value<2**(bound-1): raise ValueError('Integer range')\n"
                +"    elif kind=='DOUBLE':\n"
                +"        if type(value) not in (int,float) or not math.isfinite(value): raise ValueError('Expected finite number')\n"
                +"        value=float(value)\n"
                +"    elif kind=='BOOLEAN':\n"
                +"        if type(value) is not bool: raise ValueError('Expected boolean')\n"
                +"    elif kind=='STRING':\n"
                +"        if type(value) is not str: raise ValueError('Expected string')\n"
                +"    return value\n"
                +"data=json.load(sys.stdin)\n"
                +"kinds="+spec.parameterTypes().stream().map(t->"'"+t.name()+"'").collect(Collectors.joining(",","[","]"))+"\n"
                +"if type(data) is not dict or set(data)!=set(['args']) or type(data['args']) is not list or len(data['args'])!=len(kinds): raise ValueError('Expected args')\n"
                +"namespace=runpy.run_path('"+prefix+"/solution.py')\n"
                +"result=namespace['"+spec.name()+"'](*[check(v,k) for v,k in zip(data['args'],kinds)])\n"
                +"sys.stdout.write(json.dumps(check(result,'"+spec.returnType().name()+"'),ensure_ascii=True,allow_nan=False,separators=(',',':')))\n";
    }
    // Only the bounded JSON types above are supported. Parsing never evaluates code or resolves classes.
    private static final String JAVA_CODEC="""
class Codec {
 private final String s; private int p; Codec(String s){this.s=s;}
 Object parse(){Object v=read(0);space();if(p!=s.length())throw new IllegalArgumentException("Trailing JSON");return v;}
 void space(){while(p<s.length()&&" \\n\\r\\t".indexOf(s.charAt(p))>=0)p++;}
 char next(){if(p>=s.length())throw new IllegalArgumentException("Incomplete JSON");return s.charAt(p++);}
 Object read(int depth){if(depth>4)throw new IllegalArgumentException("JSON depth");space();char c=next();
  if(c=='"')return string();
  if(c=='['){List<Object> a=new ArrayList<>();space();if(p<s.length()&&s.charAt(p)==']'){p++;return a;}for(;;){a.add(read(depth+1));space();char x=next();if(x==']')return a;if(x!=',')throw new IllegalArgumentException("Array delimiter");}}
  if(c=='{'){Map<String,Object> m=new HashMap<>();space();if(p<s.length()&&s.charAt(p)=='}'){p++;return m;}for(;;){space();if(next()!='"')throw new IllegalArgumentException("Object key");String k=string();space();if(next()!=':')throw new IllegalArgumentException("Object colon");if(m.containsKey(k))throw new IllegalArgumentException("Duplicate key");m.put(k,read(depth+1));space();char x=next();if(x=='}')return m;if(x!=',')throw new IllegalArgumentException("Object delimiter");}}
  if(c=='t'&&s.startsWith("rue",p)){p+=3;return true;}if(c=='f'&&s.startsWith("alse",p)){p+=4;return false;}if(c=='n'&&s.startsWith("ull",p)){p+=3;return null;}
  int start=p-1;while(p<s.length()&&"-+0123456789.eE".indexOf(s.charAt(p))>=0)p++;String number=s.substring(start,p);if(!number.matches("-?(0|[1-9][0-9]*)(\\\\.[0-9]+)?([eE][+-]?[0-9]+)?"))throw new IllegalArgumentException("Invalid number");return new BigDecimal(number);
 }
 String string(){StringBuilder b=new StringBuilder();for(;;){char c=next();if(c=='"')return b.toString();if(c<' ')throw new IllegalArgumentException("Control character");if(c=='\\\\'){char e=next();switch(e){case '"':c='"';break;case '\\\\':c='\\\\';break;case '/':c='/';break;case 'b':c='\\b';break;case 'f':c='\\f';break;case 'n':c='\\n';break;case 'r':c='\\r';break;case 't':c='\\t';break;case 'u':if(p+4>s.length())throw new IllegalArgumentException();c=(char)Integer.parseInt(s.substring(p,p+4),16);p+=4;break;default:throw new IllegalArgumentException("Invalid escape");}}b.append(c);}}
 static Object value(Object v,String type){if(v==null)throw new IllegalArgumentException("Null value");if(type.endsWith("_ARRAY")){if(!(v instanceof List))throw new IllegalArgumentException("Expected array");List<?> a=(List<?>)v;String scalar=type.substring(0,type.length()-6);Class<?> component=switch(scalar){case "INT"->int.class;case "LONG"->long.class;case "DOUBLE"->double.class;case "BOOLEAN"->boolean.class;case "STRING"->String.class;default->throw new IllegalArgumentException();};Object result=java.lang.reflect.Array.newInstance(component,a.size());for(int i=0;i<a.size();i++)java.lang.reflect.Array.set(result,i,value(a.get(i),scalar));return result;}
  return switch(type){case "INT"->((BigDecimal)v).intValueExact();case "LONG"->((BigDecimal)v).longValueExact();case "DOUBLE"->{double x=((BigDecimal)v).doubleValue();if(!Double.isFinite(x))throw new IllegalArgumentException("Non finite");yield x;}case "BOOLEAN"->(Boolean)v;case "STRING"->(String)v;default->throw new IllegalArgumentException();};
 }
 static String encode(Object v){if(v==null)throw new IllegalArgumentException("Null result");if(v instanceof String){StringBuilder b=new StringBuilder("\\\"");for(char c:((String)v).toCharArray()){if(c=='"'||c=='\\\\')b.append('\\\\').append(c);else if(c<' ')b.append(String.format("\\\\u%04x",(int)c));else b.append(c);}return b.append('"').toString();}if(v.getClass().isArray()){StringJoiner j=new StringJoiner(",","[","]");for(int i=0;i<java.lang.reflect.Array.getLength(v);i++)j.add(encode(java.lang.reflect.Array.get(v,i)));return j.toString();}if(v instanceof Double&&!Double.isFinite((Double)v))throw new IllegalArgumentException("Non finite");return v.toString();}
}
""";
}
