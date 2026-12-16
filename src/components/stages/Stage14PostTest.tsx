import { Quiz,type FormProps } from '../../course/Quiz';
import { POSTTEST_QUESTIONS } from '../../data/postTestData';
export function Stage14PostTest(props:FormProps){
  return <Quiz {...props} questions={POSTTEST_QUESTIONS}/>;
}
