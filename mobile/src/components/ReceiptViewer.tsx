import React, { useEffect, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { isPdf } from "../lib/photos";
import { usePdfPages } from "./ReceiptImage";

function Page({ uri, width }: { uri: string; width: number }) {
  const [ratio, setRatio] = useState(1.4);
  useEffect(() => {
    Image.getSize(
      uri,
      (w, h) => w > 0 && setRatio(h / w),
      () => undefined,
    );
  }, [uri]);
  return (
    <Image
      source={{ uri }}
      style={{
        width,
        height: width * ratio,
        backgroundColor: "#fff",
        marginBottom: 12,
      }}
      resizeMode="contain"
    />
  );
}

/**
 * The whole receipt, full screen: every page of a PDF, or the photo.
 * Pinch to zoom in and read the small print.
 */
export function ReceiptViewer({
  uri,
  visible,
  onClose,
  title,
}: {
  uri: string | null;
  visible: boolean;
  onClose: () => void;
  title?: string | null;
}) {
  const { width } = useWindowDimensions();
  const pdf = isPdf(uri);
  const pages = usePdfPages(visible && pdf ? uri : null, 5);
  const shown = pdf ? pages : uri ? [uri] : [];

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: "#111" }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 16,
            paddingVertical: 10,
          }}
        >
          <Text
            style={{ flex: 1, color: "#fff", fontWeight: "700", fontSize: 16 }}
            numberOfLines={1}
          >
            {title || "Receipt"}
          </Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={{ color: "#fff", fontWeight: "700", fontSize: 16 }}>
              Done
            </Text>
          </Pressable>
        </View>
        <ScrollView
          maximumZoomScale={4}
          minimumZoomScale={1}
          bouncesZoom
          contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 40 }}
        >
          {shown.map((page) => (
            <Page key={page} uri={page} width={width - 16} />
          ))}
          {pdf && !shown.length ? (
            <Text style={{ color: "#bbb", textAlign: "center", marginTop: 40 }}>
              This PDF can't be shown here.
            </Text>
          ) : null}
          <Text style={{ color: "#888", textAlign: "center", marginTop: 4 }}>
            Pinch to zoom
          </Text>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
