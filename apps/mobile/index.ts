// App entry. Android's background SMS capture (lib/sms-task) must be registered before any screen loads,
// because Android can start it with no screen at all.
import './src/lib/sms-task';
import 'expo-router/entry';
