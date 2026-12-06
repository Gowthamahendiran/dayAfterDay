import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface FolderFormModalProps {
  visible: boolean;
  mode: 'create' | 'rename';
  initialName?: string;
  loading?: boolean;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

export const FolderFormModal: React.FC<FolderFormModalProps> = ({
  visible,
  mode,
  initialName = '',
  loading = false,
  onSubmit,
  onCancel,
}) => {
  const [name, setName] = useState<string>(initialName);
  const [isFocused, setIsFocused] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string>('');

  useEffect(() => {
    if (visible) {
      setName(initialName);
      setValidationError('');
    }
  }, [visible, initialName]);

  const handleSubmit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setValidationError('Please enter a folder name.');
      return;
    }
    if (trimmed.length > 60) {
      setValidationError('Folder name cannot exceed 60 characters.');
      return;
    }
    setValidationError('');
    onSubmit(trimmed);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={loading ? undefined : onCancel}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={loading ? undefined : onCancel}
        />
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons
              name={mode === 'create' ? 'folder-open-outline' : 'create-outline'}
              size={26}
              color="#007aff"
            />
          </View>

          <Text style={styles.title}>
            {mode === 'create' ? 'Create Folder' : 'Rename Folder'}
          </Text>
          <Text style={styles.subtitle}>
            {mode === 'create'
              ? 'Give your new notes folder a custom name.'
              : 'Enter a new name for this folder.'}
          </Text>

          <View style={[styles.inputBox, isFocused && styles.inputBoxFocused]}>
            <TextInput
              style={styles.textInput}
              value={name}
              onChangeText={(val) => {
                setName(val);
                if (validationError) setValidationError('');
              }}
              placeholder="e.g., Buy Things"
              placeholderTextColor="#94a3b8"
              maxLength={60}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              editable={!loading}
            />
          </View>

          {validationError ? (
            <Text style={styles.errorText}>{validationError}</Text>
          ) : null}

          <View style={styles.buttonsRow}>
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={onCancel}
              activeOpacity={0.8}
              disabled={loading}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.submitButton, loading && styles.buttonDisabled]}
              onPress={handleSubmit}
              activeOpacity={0.85}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Text style={styles.submitButtonText}>
                  {mode === 'create' ? 'Create' : 'Save'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#ffffff',
    borderRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 26,
    paddingBottom: 22,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#ebf3ff',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0f172a',
    textAlign: 'center',
    marginBottom: 6,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13.5,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 18,
  },
  inputBox: {
    width: '100%',
    height: 48,
    backgroundColor: '#f8fafc',
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
    borderRadius: 14,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  inputBoxFocused: {
    borderColor: '#007aff',
    backgroundColor: '#ffffff',
  },
  textInput: {
    fontSize: 15.5,
    fontWeight: '500',
    color: '#0f172a',
    paddingVertical: 0,
  },
  errorText: {
    width: '100%',
    fontSize: 12.5,
    color: '#ef4444',
    fontWeight: '500',
    marginTop: 8,
    textAlign: 'left',
  },
  buttonsRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 12,
    marginTop: 20,
  },
  cancelButton: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  cancelButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#475569',
  },
  submitButton: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#007aff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#007aff',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 3,
  },
  submitButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#ffffff',
  },
  buttonDisabled: {
    opacity: 0.7,
  },
});

