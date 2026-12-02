import { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme";

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: c.card, borderColor: c.line, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, gap: 10 }}>
      <Ionicons name="search" size={20} color={c.muted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        style={{ flex: 1, minHeight: 50, fontSize: 16, color: c.text }}
        autoCorrect={false}
        returnKeyType="search"
      />
      {value ? <Ionicons name="close-circle" size={20} color={c.muted} onPress={() => onChange("")} /> : null}
    </View>
  );
}

/** Debounce a value (search as you type without a request per key press). */
export function useDebounced<T>(v: T, ms = 300): T {
  const [d, setD] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setD(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return d;
}
